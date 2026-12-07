import { Router } from 'express'
import {
  conflicts,
  courseBatchCreateSchema,
  courseBatchSchema,
  courseIdsSchema,
  coursePatchSchema,
  DAYS,
  hs,
  type Course,
} from '@sched/shared'
import { exec, pool, q, tx, type Db } from '../db/pool'
import { audit } from '../lib/audit'
import { notify } from '../services/notices'
import { notFound } from '../lib/errors'
import { requireRole } from '../middleware/auth'
import { body, param } from '../middleware/validate'
import { loadCourses, nextId } from '../services/repo'
import { assertRefs } from '../services/refs'

export const coursesRouter = Router()
coursesRouter.use(requireRole('admin'))

async function setStudents(db: Db, sbx: string, courseId: string, students: string[]) {
  await exec(db, 'DELETE FROM course_students WHERE sandbox_id = ? AND course_id = ?', [sbx, courseId])
  const uniq = [...new Set(students)]
  if (uniq.length)
    await exec(db, 'INSERT INTO course_students (sandbox_id, course_id, student_id, position) VALUES ?', [
      uniq.map((s, i) => [sbx, courseId, s, i]),
    ])
}

/** 寫入後回傳全部課程與新產生的衝突，前端直接更新畫面 */
async function result(sbx: string, touched: string[]) {
  const courses = await loadCourses(pool, sbx)
  const set = new Set(touched)
  const warnings = conflicts(courses)
    .filter((c) => set.has(c.a.id) || set.has(c.b.id))
    .map((c) => ({ a: c.a.id, b: c.b.id, kind: c.kind, codes: [c.a.code, c.b.code] }))
  return { courses, warnings }
}

const describe = (c: Pick<Course, 'name' | 'day' | 'start' | 'dur'> & { code?: string }) =>
  `${c.name}${c.code ? ' ' + c.code : ''} ${DAYS[c.day - 1]} ${hs(c.start)}–${hs(c.start + c.dur)}`

/** 建立課程（排課頁一次可建立多天 × 多班） */
coursesRouter.post('/', async (req, res) => {
  const { courses } = body(req, courseBatchCreateSchema)
  const sbx = req.sandbox!.id
  const ids = await tx(async (conn) => {
    await assertRefs(conn, sbx, {
      teachers: courses.map((c) => c.teacher),
      rooms: courses.map((c) => c.room),
      students: courses.flatMap((c) => c.students),
    })
    const out: string[] = []
    for (const c of courses) {
      const id = await nextId(conn, 'courses', sbx, 'C', 3)
      await exec(
        conn,
        `INSERT INTO courses (sandbox_id, id, term, type, name, level, day, start_hour, duration, teacher_id, room_id, cap, repeat_text, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          sbx,
          id,
          c.term,
          c.type,
          c.name,
          c.type === '選修' ? '—' : c.level,
          c.day,
          c.start,
          c.dur,
          c.teacher,
          c.room,
          c.cap,
          c.repeat,
          c.status,
        ],
      )
      await setStudents(conn, sbx, id, c.type === '選修' ? [] : c.students)
      out.push(id)
    }
    const first = courses[0]!
    await audit(req, '新增', `課程 ${first.name}（${first.type}）共 ${courses.length} 筆`, conn)
    return out
  })
  res.status(201).json({ ids, ...(await result(sbx, ids)) })
})

const COLS: Record<string, string> = {
  name: 'name',
  level: 'level',
  day: 'day',
  start: 'start_hour',
  dur: 'duration',
  teacher: 'teacher_id',
  room: 'room_id',
  cap: 'cap',
  repeat: 'repeat_text',
  status: 'status',
}

/** 修改課程：移動時段、調整時數、換教室、編輯學生名單… */
coursesRouter.patch('/:id', async (req, res) => {
  const id = param(req, 'id')
  const { reason, students, ...patch } = body(req, coursePatchSchema)
  const sbx = req.sandbox!.id
  await tx(async (conn) => {
    const before = (await loadCourses(conn, sbx)).find((c) => c.id === id)
    if (!before) throw notFound('找不到這門課程')
    const next = { ...before, ...patch }
    if (next.start + next.dur > 18) next.dur = 18 - next.start
    await assertRefs(conn, sbx, { teachers: [next.teacher], rooms: [next.room], students })
    const keys = Object.keys(patch).filter((k) => k !== 'dur')
    if (Object.keys(patch).length)
      await exec(
        conn,
        `UPDATE courses SET ${[...keys.map((k) => `${COLS[k]} = ?`), 'duration = ?'].join(', ')} WHERE sandbox_id = ? AND id = ?`,
        [...keys.map((k) => (next as Record<string, unknown>)[k]), next.dur, sbx, id],
      )
    if (students) await setStudents(conn, sbx, id, before.type === '選修' ? [] : students)
    const moved = patch.day !== undefined || patch.start !== undefined || patch.dur !== undefined
    const detail = moved
      ? `${before.code} ${reason ?? '調整'}：${describe(before)} → ${DAYS[next.day - 1]} ${hs(next.start)}–${hs(next.start + next.dur)}`
      : `課程 ${before.name} ${before.code}${patch.room ? ' → 教室 ' + patch.room : ''}${students ? `（學生 ${students.length} 人）` : ''}`
    await audit(req, moved ? '排課異動' : '修改', detail, conn)
  })
  res.json(await result(sbx, [id]))
})

/** 刪除課程（可多筆） */
coursesRouter.delete('/', async (req, res) => {
  const { ids } = body(req, courseIdsSchema)
  const sbx = req.sandbox!.id
  await tx(async (conn) => {
    const rows = await q<{ id: string; name: string }>(
      conn,
      'SELECT id, name FROM courses WHERE sandbox_id = ? AND id IN (?)',
      [sbx, ids],
    )
    if (!rows.length) throw notFound('找不到要刪除的課程')
    await exec(conn, 'DELETE FROM courses WHERE sandbox_id = ? AND id IN (?)', [sbx, rows.map((r) => r.id)])
    await audit(
      req,
      '刪除',
      `課程 ${rows
        .map((r) => r.name)
        .slice(0, 3)
        .join('、')}${rows.length > 3 ? ` 等 ${rows.length} 門` : ''}`,
      conn,
    )
  })
  res.json(await result(sbx, []))
})

/** 批次操作：發布草稿、更換教室、發送通知 */
coursesRouter.post('/batch', async (req, res) => {
  const v = body(req, courseBatchSchema)
  const sbx = req.sandbox!.id
  await tx(async (conn) => {
    if (v.action === 'publish') {
      const r = await exec(
        conn,
        "UPDATE courses SET status = '正常' WHERE sandbox_id = ? AND id IN (?) AND status = '草稿'",
        [sbx, v.ids],
      )
      await audit(req, '發布', `發布草稿課程 ${r.affectedRows} 門`, conn)
    } else if (v.action === 'room') {
      await assertRefs(conn, sbx, { rooms: [v.room] })
      await exec(conn, 'UPDATE courses SET room_id = ? WHERE sandbox_id = ? AND id IN (?)', [v.room, sbx, v.ids])
      await audit(req, '修改', `批次更換教室 → ${v.room}（${v.ids.length} 門）`, conn)
    } else {
      // 通知這些課程的學生與授課老師（各自在學生端、老師端看得到）
      const msg = v.msg?.trim() || '本課程上課教室／時段已更新，請登入排課系統查看最新課表。'
      const list = (await loadCourses(conn, sbx)).filter((c) => v.ids.includes(c.id))
      for (const c of list) {
        const title = `課程異動通知：${c.code} ${c.name}`
        await notify(conn, sbx, 'student', c.students, { kind: '課程', title, body: msg, sender: req.user!.name })
        await notify(conn, sbx, 'teacher', [c.teacher], { kind: '課程', title, body: msg, sender: req.user!.name })
      }
      await audit(
        req,
        '通知',
        `發送課程異動通知（${v.ids.length} 門課程，學生與老師共 ${list.reduce((n, c) => n + c.students.length + 1, 0)} 位）`,
        conn,
      )
    }
  })
  res.json(await result(sbx, v.action === 'room' ? v.ids : []))
})
