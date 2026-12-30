import { Router } from 'express'
import {
  DEFAULT_REPEAT,
  nextTermPublishSchema,
  planNextTerm,
  termEnded,
  type CourseCreate,
  type StudentType,
} from '@sched/shared'
import { exec, pool, q, tx } from '../db/pool'
import { audit } from '../lib/audit'
import { badRequest, conflict } from '../lib/errors'
import { sandboxToday } from '../lib/time'
import { requireRole } from '../middleware/auth'
import { body } from '../middleware/validate'
import { insertCourse } from '../services/courses'
import { notify } from '../services/notices'
import { assertOpen, loadCourses, loadRooms, loadSettings, loadStudents, loadTerms, pickTerm } from '../services/repo'
import { assertRefs } from '../services/refs'

export const nextTermRouter = Router()
nextTermRouter.use(requireRole('admin'))

/**
 * 正式發佈預排課表：從來源季別產生目標季別的課程與學生名單，兩季各自獨立。
 * 級數升一級、時段不變（A1 → B1）；確定續讀的學生自動編入，放不下的列在「未編班」。
 * 目標季別原本已有的課程與學生會保留。
 */
nextTermRouter.post('/publish', async (req, res) => {
  const { from, to: target, scope, overrides, studentTo, confirmed } = body(req, nextTermPublishSchema)
  const sbx = req.sandbox!.id
  const out = await tx(async (conn) => {
    const terms = await loadTerms(conn, sbx)
    const src = await pickTerm(conn, req.sandbox!, from)
    const next = assertOpen(terms, target, req.sandbox!)
    if (src.program !== 'reg' || next.program !== 'reg') throw badRequest('自動分配只用在四季班')
    if (next.start <= src.start) throw badRequest('目標季別要在來源季別之後')
    if (next.from === src.id) throw conflict(`${next.id}已經由${src.id}發佈過，請到課程管理調整`)
    const [settings, courses, students, rooms] = [
      await loadSettings(conn, sbx),
      await loadCourses(conn, sbx),
      await loadStudents(conn, sbx, src.id),
      await loadRooms(conn, sbx),
    ]
    await assertRefs(conn, sbx, {
      teachers: Object.values(overrides).flatMap((o) => (o.teacher ? [o.teacher] : [])),
      rooms: Object.values(overrides).flatMap((o) => (o.room ? [o.room] : [])),
    })
    const cap = new Map(rooms.map((r) => [r.id, r.cap]))
    const roomOf = new Map(courses.map((c) => [c.id, overrides[c.id]?.room ?? c.room]))
    const plan = planNextTerm(courses, students, src.id, {
      scope,
      autoAssign: settings.autoAssign,
      regradeGap: settings.regradeGap,
      studentTo,
      confirmed,
      roomCap: (id) => cap.get(roomOf.get(id) ?? '') ?? Infinity,
    })
    if (!plan.map.length) throw conflict(`${src.id}還沒有可以分配的課程`)

    // 1. 學生：不續讀的不帶過去；確定分配的升一級，其餘留待判定。目標季別已經有的學生不動
    const had = new Set(courses.filter((c) => c.term === src.id).flatMap((c) => c.students))
    const here = new Set(
      (
        await q<{ student_id: string }>(
          conn,
          'SELECT student_id FROM enrollments WHERE sandbox_id = ? AND term_id = ?',
          [sbx, next.id],
        )
      ).map((r) => r.student_id),
    )
    const rows = plan.stu
      .filter((x) => x.st !== '不續讀' && !here.has(x.s.id))
      .map(({ s, to, st }) => {
        const attended = had.has(s.id) || s.hist.some((h) => h[0] === src.id)
        const ok = st === '自動分配' && to !== '—'
        const graded = s.level !== '—'
        // 這一季有上課就是延續生；沒上到課的舊生算回流生，空的季數加一
        const type: StudentType = attended ? 'cont' : s.type === 'new' ? 'new' : 'ret'
        return [
          sbx,
          next.id,
          s.id,
          ok ? to[0] : '—',
          to !== '—' ? (to[1] ?? s.code) : s.code,
          type,
          type === 'ret' ? s.gap + 1 : 0,
          s.forced ? JSON.stringify(s.forced) : null,
          JSON.stringify(s.tests),
          0,
          100,
          to !== '—' ? to[0] : graded ? s.level : s.sug,
          ok ? '判定完成' : graded ? '待判定' : s.judge,
          ok ? req.user!.name.slice(0, 16) : '',
          type === 'new' ? '—' : '未回覆',
        ]
      })
    if (rows.length)
      await exec(
        conn,
        `INSERT INTO enrollments (sandbox_id, term_id, student_id, level, slot_code, type, gap, forced, tests, hours, attendance,
           suggested, judge, judged_by, renew) VALUES ?`,
        [rows],
      )
    // 這一季有上課的學生，把這一季寫進學習歷程
    for (const { s } of plan.stu) {
      const lv = s.level === '—' ? courses.find((c) => c.term === src.id && c.students.includes(s.id))?.level : s.level
      if (!lv || lv === '—' || !had.has(s.id) || s.hist.some((h) => h[0] === src.id)) continue
      await exec(conn, 'UPDATE students SET history = ? WHERE sandbox_id = ? AND id = ?', [
        JSON.stringify([[src.id, lv], ...s.hist]),
        sbx,
        s.id,
      ])
    }

    // 2. 課程：還沒指派老師的先存成草稿
    const ids: string[] = []
    for (const m of plan.map) {
      const teacher = overrides[m.src.id]?.teacher ?? m.teacher ?? ''
      const room = roomOf.get(m.src.id)!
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
          room,
          cap: m.src.cap,
          students: plan.seats[m.src.id]!.filter((id) => !here.has(id)),
          repeat: DEFAULT_REPEAT,
          status: teacher && room ? '正常' : '草稿',
        }),
      )
    }
    await exec(conn, 'UPDATE terms SET from_term = ? WHERE sandbox_id = ? AND id = ?', [src.id, sbx, next.id])
    const teachers = plan.map.flatMap((m) => overrides[m.src.id]?.teacher ?? m.teacher ?? [])
    await notify(conn, req.sandbox!, 'teacher', teachers, {
      kind: '課表',
      title: `${next.id}預排課表已發布`,
      body: `你在${next.id}的授課班級與時段已排定，請在「我的課表」切換到${next.id}確認；如需調整請聯絡排課老師。`,
      sender: req.user!.name,
    })
    await audit(
      req,
      '發布',
      `正式發佈${next.id}預排課表（來源 ${src.id}${termEnded(terms, src, sandboxToday(req.sandbox!)) ? '，已結束' : ''}；${ids.length} 個班，學生 ${rows.length} 位）`,
      conn,
    )
    return { ids, term: next.id, waiting: plan.wait.length }
  })
  res.json({ ...out, terms: await loadTerms(pool, sbx), courses: await loadCourses(pool, sbx) })
})
