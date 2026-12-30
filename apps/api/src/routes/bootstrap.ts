import { Router } from 'express'
import { conflicts, type Bootstrap, type Course } from '@sched/shared'
import { pool, q } from '../db/pool'
import { hasRole } from '../middleware/auth'
import {
  loadCourses,
  loadHeadcount,
  loadHolidays,
  loadIgnored,
  loadLoans,
  loadPlacers,
  loadRooms,
  loadSettings,
  loadStudents,
  loadSubjects,
  loadTeachers,
  loadTerms,
  pickTerm,
} from '../services/repo'
import { loadNotices, markRead } from '../services/notices'
import { loadRequests } from '../services/requests'
import { sandboxExpiresAt } from '../services/sandbox'
import { sandboxToday } from '../lib/time'

export const bootstrapRouter = Router()

const loadPwRequests = async (sbx: string) =>
  (
    await q<{ name: string }>(
      pool,
      "SELECT name FROM users WHERE sandbox_id = ? AND reset_requested_at IS NOT NULL AND status = '啟用' ORDER BY reset_requested_at",
      [sbx],
    )
  ).map((u) => u.name)

/** 只有老師身分時：自己的課，加上和自己衝堂的課（去掉學生名單），其餘不回傳。草稿還沒發布，一律看不到 */
function onlyMine(all: Course[], { terms, holidays }: Pick<Bootstrap, 'terms' | 'holidays'>, teacherId: string | null) {
  const open = all.filter((c) => c.status === '正常')
  const mine = open.filter((c) => c.teacher === teacherId)
  const ids = new Set(mine.map((c) => c.id))
  const hit = new Set(
    conflicts(open, terms, holidays).flatMap((x) => (ids.has(x.a.id) ? [x.b.id] : ids.has(x.b.id) ? [x.a.id] : [])),
  )
  return [...mine, ...open.filter((c) => hit.has(c.id) && !ids.has(c.id)).map((c) => ({ ...c, students: [] }))]
}

/** 登入後一次取回某一季畫面需要的資料；衍生數值（衝突、時數…）由前端用共用規則計算 */
bootstrapRouter.get('/bootstrap', async (req, res) => {
  const sbx = req.sandbox!.id
  const term = (await pickTerm(pool, req.sandbox!, req.query.term)).id
  const admin = hasRole(req, 'admin')
  const seeAll = admin || hasRole(req, 'placer')
  const tid = req.user!.teacherId
  const [
    terms,
    allCourses,
    allTeachers,
    allStudents,
    rooms,
    subjects,
    settings,
    requests,
    ignored,
    placers,
    notices,
    headcount,
    pwRequests,
    holidays,
    loans,
  ] = await Promise.all([
    loadTerms(pool, sbx),
    loadCourses(pool, sbx),
    loadTeachers(pool, sbx),
    loadStudents(pool, sbx, term),
    loadRooms(pool, sbx),
    loadSubjects(pool, sbx),
    loadSettings(pool, sbx),
    admin ? loadRequests(pool, sbx) : Promise.resolve([]),
    loadIgnored(pool, sbx),
    seeAll ? loadPlacers(pool, sbx) : Promise.resolve([]),
    tid && hasRole(req, 'teacher') ? loadNotices(pool, sbx, 'teacher', tid) : Promise.resolve([]),
    admin ? loadHeadcount(pool, sbx) : Promise.resolve([]),
    admin ? loadPwRequests(sbx) : Promise.resolve([]),
    loadHolidays(pool, sbx),
    admin ? loadLoans(pool, sbx) : Promise.resolve([]),
  ])
  const courses = seeAll ? allCourses : onlyMine(allCourses, { terms, holidays }, tid)
  const mine = new Set(courses.flatMap((c) => (c.teacher === tid ? c.students : [])))
  const { username, name, roles, teacherId, mustChangePassword } = req.user!
  const data: Bootstrap = {
    me: { username, name, roles, teacherId, mustChangePassword },
    today: sandboxToday(req.sandbox!),
    dayShift: req.sandbox!.dayShift,
    terms,
    term,
    holidays,
    loans,
    courses,
    // 其他老師的志願、時數只有管理者看得到
    teachers: admin ? allTeachers : allTeachers.filter((t) => t.id === tid),
    students: seeAll ? allStudents : allStudents.filter((s) => mine.has(s.id)),
    rooms,
    headcount,
    subjects,
    settings: admin ? settings : { ...settings, openDecisions: {}, openSubjects: {} },
    ignored,
    placers,
    requests,
    pwRequests,
    notices,
    sandbox: { id: sbx.slice(0, 6), expiresAt: sandboxExpiresAt(req.sandbox!.lastSeenAt) },
  }
  res.json(data)
})

/** 老師打開通知後標為已讀 */
bootstrapRouter.post('/notices/read', async (req, res) => {
  const sbx = req.sandbox!.id
  const tid = req.user!.teacherId
  if (tid) await markRead(pool, req.sandbox!, 'teacher', tid)
  res.json({ notices: tid ? await loadNotices(pool, sbx, 'teacher', tid) : [] })
})
