import { Router } from 'express'
import {
  currentTerm,
  DEFAULT_REPEAT,
  followingTerm,
  nextTermPublishSchema,
  planNextTerm,
  type CourseCreate,
} from '@sched/shared'
import { exec, pool, tx } from '../db/pool'
import { audit } from '../lib/audit'
import { conflict } from '../lib/errors'
import { requireRole } from '../middleware/auth'
import { body } from '../middleware/validate'
import { insertCourse } from '../services/courses'
import { notify } from '../services/notices'
import { loadCourses, loadRooms, loadSettings, loadStudents, loadTerms } from '../services/repo'
import { assertRefs } from '../services/refs'

export const nextTermRouter = Router()
nextTermRouter.use(requireRole('admin'))

/**
 * 正式發佈下一季預排課表：下一季自成一季，課程與學生名單都是新的一份，之後調整不會動到本季。
 * 級數升一級、時段不變（A1 → B1）；確定續讀的學生自動編入，放不下的列在「未編班」。
 */
nextTermRouter.post('/publish', async (req, res) => {
  const { scope, overrides, studentTo, confirmed } = body(req, nextTermPublishSchema)
  const sbx = req.sandbox!.id
  const out = await tx(async (conn) => {
    const terms = await loadTerms(conn, sbx)
    const cur = currentTerm(terms)
    const next = followingTerm(terms, cur.id)
    if (!next) throw conflict('還沒有設定下一季的日期')
    if (next.state !== 'closed') throw conflict(`${next.id}已經發佈過，請到課程管理調整`)
    const [settings, courses, students, rooms] = [
      await loadSettings(conn, sbx),
      await loadCourses(conn, sbx),
      await loadStudents(conn, sbx, cur.id),
      await loadRooms(conn, sbx),
    ]
    await assertRefs(conn, sbx, {
      teachers: Object.values(overrides).flatMap((o) => (o.teacher ? [o.teacher] : [])),
      rooms: Object.values(overrides).flatMap((o) => (o.room ? [o.room] : [])),
    })
    const cap = new Map(rooms.map((r) => [r.id, r.cap]))
    const roomOf = new Map(courses.map((c) => [c.id, overrides[c.id]?.room ?? c.room]))
    const plan = planNextTerm(courses, students, cur.id, {
      scope,
      autoAssign: settings.autoAssign,
      regradeGap: settings.regradeGap,
      studentTo,
      confirmed,
      roomCap: (id) => cap.get(roomOf.get(id) ?? '') ?? Infinity,
    })

    // 1. 學生：不續讀的不帶過去；確定分配的升一級，其餘留待判定
    const had = new Set(courses.filter((c) => c.term === cur.id).flatMap((c) => c.students))
    const rows = plan.stu
      .filter((x) => x.st !== '不續讀')
      .map(({ s, to, st }) => {
        const placed = had.has(s.id)
        const ok = st === '自動分配' && to !== '—'
        const graded = s.level !== '—'
        return [
          sbx,
          next.id,
          s.id,
          graded ? (ok ? to[0] : '—') : '—',
          graded && to !== '—' ? (to[1] ?? s.code) : s.code,
          graded && (placed || s.type === 'new') ? 'cont' : s.type,
          placed ? 0 : s.gap,
          s.forced ? JSON.stringify(s.forced) : null,
          JSON.stringify(s.tests),
          0,
          100,
          graded ? (to === '—' ? s.level : to[0]) : s.sug,
          graded ? (ok ? '判定完成' : '待判定') : s.judge,
          graded && ok ? req.user!.name.slice(0, 16) : '',
          graded ? '未回覆' : '—',
        ]
      })
    if (rows.length)
      await exec(
        conn,
        `INSERT INTO enrollments (sandbox_id, term_id, student_id, level, slot_code, type, gap, forced, tests, hours, attendance,
           suggested, judge, judged_by, renew) VALUES ?`,
        [rows],
      )
    // 本季有上課的學生，把這一季寫進學習歷程
    for (const { s } of plan.stu) {
      if (s.level === '—' || !had.has(s.id) || s.hist.some((h) => h[0] === cur.id)) continue
      await exec(conn, 'UPDATE students SET history = ? WHERE sandbox_id = ? AND id = ?', [
        JSON.stringify([[cur.id, s.level], ...s.hist]),
        sbx,
        s.id,
      ])
    }

    // 2. 課程：還沒指派老師的先存成草稿
    const ids: string[] = []
    for (const m of plan.map) {
      const teacher = overrides[m.src.id]?.teacher ?? m.teacher
      ids.push(
        await insertCourse(conn, sbx, {
          term: next.id,
          type: m.src.type,
          name: m.src.name,
          level: m.level as CourseCreate['level'],
          days: m.src.days,
          start: m.src.start,
          dur: m.src.dur,
          teacher,
          room: roomOf.get(m.src.id)!,
          cap: m.src.cap,
          students: plan.seats[m.src.id]!,
          repeat: DEFAULT_REPEAT,
          status: teacher ? '正常' : '草稿',
        }),
      )
    }
    await exec(conn, "UPDATE terms SET state = 'open' WHERE sandbox_id = ? AND id = ?", [sbx, next.id])
    const teachers = plan.map.flatMap((m) => overrides[m.src.id]?.teacher ?? m.teacher ?? [])
    await notify(conn, sbx, 'teacher', teachers, {
      kind: '課表',
      title: `${next.id}預排課表已發布`,
      body: `你下一季的授課班級與時段已排定，請在「我的課表」切換到${next.id}確認；如需調整請聯絡排課老師。`,
      sender: req.user!.name,
    })
    await audit(req, '發布', `正式發佈${next.id}預排課表（${ids.length} 個班，學生 ${rows.length} 位）`, conn)
    return { ids, term: next.id, waiting: plan.wait.length }
  })
  res.json({ ...out, terms: await loadTerms(pool, sbx), courses: await loadCourses(pool, sbx) })
})
