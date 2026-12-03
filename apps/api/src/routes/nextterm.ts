import { Router } from 'express'
import { NEXT_TERM, nextTermPublishSchema, planNextTerm, TERM, TERM_DATES } from '@sched/shared'
import { exec, pool, tx } from '../db/pool'
import { audit } from '../lib/audit'
import { conflict } from '../lib/errors'
import { requireRole } from '../middleware/auth'
import { body } from '../middleware/validate'
import { loadCourses, loadSettings, loadStudents, nextId } from '../services/repo'
import { assertRefs } from '../services/refs'

export const nextTermRouter = Router()
nextTermRouter.use(requireRole('admin'))

/** 正式發佈下一季預排課表：依本季課程產生下一季課程，續讀生自動升級分配 */
nextTermRouter.post('/publish', async (req, res) => {
  const { scope, overrides, studentTo } = body(req, nextTermPublishSchema)
  const sbx = req.sandbox!.id
  const ids = await tx(async (conn) => {
    const settings = await loadSettings(conn, sbx)
    if (settings.nextTermPublished) throw conflict(`${NEXT_TERM} 已經發佈過了`)
    const plan = planNextTerm(await loadCourses(conn, sbx), await loadStudents(conn, sbx), TERM, scope)
    await assertRefs(conn, sbx, {
      teachers: Object.values(overrides).flatMap((o) => (o.teacher ? [o.teacher] : [])),
      rooms: Object.values(overrides).flatMap((o) => (o.room ? [o.room] : [])),
    })
    const [, end] = TERM_DATES[NEXT_TERM]!
    const out: string[] = []
    for (const m of plan.map) {
      const o = overrides[m.src.id] ?? {}
      const id = await nextId(conn, 'courses', sbx, 'C', 3)
      await exec(
        conn,
        `INSERT INTO courses (sandbox_id, id, term, type, name, level, day, start_hour, duration, teacher_id, room_id, cap, repeat_text, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '正常')`,
        [
          sbx,
          id,
          NEXT_TERM,
          m.src.type,
          m.src.name,
          m.level,
          m.src.day,
          m.src.start,
          m.src.dur,
          o.teacher ?? m.teacher ?? m.src.teacher,
          o.room ?? m.src.room,
          m.src.cap,
          `每週重複，至 ${end.replaceAll('-', '/')}（共 12 週）`,
        ],
      )
      const students =
        scope === 'students'
          ? plan.stu.filter((x) => (studentTo[x.s.id] ?? x.to) === m.code && x.st === '自動分配').map((x) => x.s.id)
          : []
      if (students.length)
        await exec(conn, 'INSERT INTO course_students (sandbox_id, course_id, student_id, position) VALUES ?', [
          students.map((s, i) => [sbx, id, s, i]),
        ])
      out.push(id)
    }
    await exec(
      conn,
      "INSERT INTO settings (sandbox_id, k, v) VALUES (?, 'nextTermPublished', 'true') ON DUPLICATE KEY UPDATE v = 'true'",
      [sbx],
    )
    await audit(req, '發布', `正式發佈 ${NEXT_TERM} 預排課表（${out.length} 個班）`, conn)
    return out
  })
  res.json({ ids, courses: await loadCourses(pool, sbx), settings: await loadSettings(pool, sbx) })
})
