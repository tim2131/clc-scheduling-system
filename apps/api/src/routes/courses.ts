import { Router } from 'express'
import {
  conflicts,
  courseBatchCreateSchema,
  courseBatchSchema,
  courseGroupSaveSchema,
  courseIdsSchema,
  coursePatchSchema,
  courseTime,
  transferSchema,
} from '@sched/shared'
import { exec, pool, q, tx } from '../db/pool'
import { audit } from '../lib/audit'
import { badRequest, conflict, notFound } from '../lib/errors'
import { requireRole } from '../middleware/auth'
import { body, param } from '../middleware/validate'
import { insertCourse, setStudents, updateCourse } from '../services/courses'
import { notify } from '../services/notices'
import { loadCourses, loadTerms, pickTerm } from '../services/repo'
import { assertEnrolled, assertRefs } from '../services/refs'
import { assertCourseNames } from '../services/subjects'

export const coursesRouter = Router()
coursesRouter.use(requireRole('admin'))

/** 寫入後回傳全部課程與新產生的衝突，前端直接更新畫面 */
async function result(sbx: string, touched: string[]) {
  const [courses, terms] = await Promise.all([loadCourses(pool, sbx), loadTerms(pool, sbx)])
  const set = new Set(touched)
  const warnings = conflicts(courses, terms)
    .filter((c) => set.has(c.a.id) || set.has(c.b.id))
    .map((c) => ({ a: c.a.id, b: c.b.id, kind: c.kind, codes: [c.a.code, c.b.code] }))
  return { courses, warnings }
}

const names = (list: { name: string }[]) =>
  `${list
    .slice(0, 3)
    .map((r) => r.name)
    .join('、')}${list.length > 3 ? ` 等 ${list.length} 門` : ''}`

/** 建立課程：同一個時段一次可以開好幾個平行班 */
coursesRouter.post('/', async (req, res) => {
  const { courses } = body(req, courseBatchCreateSchema)
  const sbx = req.sandbox!.id
  const ids = await tx(async (conn) => {
    for (const id of new Set(courses.map((c) => c.term))) {
      const t = await pickTerm(conn, sbx, id)
      if (t.state === 'closed') throw conflict(`${t.id}還沒有開放排課，請先發佈前一季的課表`)
      await assertEnrolled(
        conn,
        sbx,
        id,
        courses.filter((c) => c.term === id).flatMap((c) => c.students),
      )
    }
    await assertRefs(conn, sbx, { teachers: courses.map((c) => c.teacher), rooms: courses.map((c) => c.room) })
    await assertCourseNames(conn, sbx, courses)
    const out: string[] = []
    for (const c of courses) out.push(await insertCourse(conn, sbx, c))
    const first = courses[0]!
    await audit(
      req,
      '新增',
      `課程 ${first.name}（${first.type}）${courseTime(first)}${courses.length > 1 ? `，共 ${courses.length} 班` : ''}`,
      conn,
    )
    return out
  })
  res.status(201).json({ ids, ...(await result(sbx, ids)) })
})

/** 編輯同時段的一組班：改掉原本的、補上新增的、刪掉移除的，一次完成 */
coursesRouter.put('/group', async (req, res) => {
  const { ids, courses } = body(req, courseGroupSaveSchema)
  const sbx = req.sandbox!.id
  const saved = await tx(async (conn) => {
    const before = (await loadCourses(conn, sbx)).filter((c) => ids.includes(c.id))
    if (before.length !== ids.length) throw notFound('課程已被刪除，請重新整理後再試')
    const term = before[0]!.term
    if (courses.some((c) => c.term !== term)) throw badRequest('不能把課程改到其他季別')
    if (courses.some((c) => c.id && !ids.includes(c.id))) throw badRequest('課程編號不正確')
    await assertCourseNames(
      conn,
      sbx,
      courses,
      before.map((c) => c.name),
    )
    await assertRefs(conn, sbx, { teachers: courses.map((c) => c.teacher), rooms: courses.map((c) => c.room) })
    await assertEnrolled(
      conn,
      sbx,
      term,
      courses.flatMap((c) => c.students),
    )
    const out: string[] = []
    for (const { id, ...c } of courses) {
      if (!id) out.push(await insertCourse(conn, sbx, c))
      else {
        await updateCourse(conn, sbx, id, {
          ...c,
          level: c.type === '選修' ? '—' : c.level,
          students: c.type === '選修' ? [] : c.students,
        })
        out.push(id)
      }
    }
    const gone = ids.filter((id) => !out.includes(id))
    if (gone.length) await exec(conn, 'DELETE FROM courses WHERE sandbox_id = ? AND id IN (?)', [sbx, gone])
    const c = courses[0]!
    await audit(
      req,
      '修改',
      `課程 ${before.map((x) => x.code).join('、')} ${c.name}：${courseTime(c)}，${courses.length} 班、學生共 ${courses.reduce((n, x) => n + x.students.length, 0)} 人`,
      conn,
    )
    return out
  })
  res.json({ ids: saved, ...(await result(sbx, saved)) })
})

/** 學生換班；at 有值時是復原，放回原本的順位 */
coursesRouter.post('/transfer', async (req, res) => {
  const v = body(req, transferSchema)
  const sbx = req.sandbox!.id
  await tx(async (conn) => {
    const all = await loadCourses(conn, sbx)
    const from = all.find((c) => c.id === v.from)
    const to = all.find((c) => c.id === v.to)
    if (!from || !to) throw notFound('找不到這門課程')
    if (from.term !== to.term || to.type === '選修') throw badRequest('只能換到同一季的小班課程')
    if (!from.students.includes(v.student)) throw conflict('學生已經不在原本的班級，請重新整理')
    if (to.students.includes(v.student)) throw conflict(`學生已經在 ${to.code}`)
    await setStudents(
      conn,
      sbx,
      from.id,
      from.students.filter((s) => s !== v.student),
    )
    const list = [...to.students]
    list.splice(v.at ?? list.length, 0, v.student)
    await setStudents(conn, sbx, to.id, list)
    const [s] = await q<{ zh: string }>(conn, 'SELECT zh FROM students WHERE sandbox_id = ? AND id = ?', [
      sbx,
      v.student,
    ])
    await notify(conn, sbx, 'student', [v.student], {
      kind: '換班',
      title: `班級調整：${from.code} → ${to.code}`,
      body: `你的班級改為 ${to.code} ${to.name}（${courseTime(to)}，${to.room} 教室），請依新的課表上課。`,
      sender: req.user!.name,
    })
    await audit(
      req,
      '排課異動',
      `${v.at === undefined ? '' : '復原：'}${s?.zh ?? v.student} 從 ${from.code} 換到 ${to.code}（${courseTime(to)}）`,
      conn,
    )
  })
  res.json(await result(sbx, [v.from, v.to]))
})

/** 修改課程：移動時段、調整時數、換教室、編輯學生名單… */
coursesRouter.patch('/:id', async (req, res) => {
  const id = param(req, 'id')
  const { reason, ...patch } = body(req, coursePatchSchema)
  const sbx = req.sandbox!.id
  await tx(async (conn) => {
    const before = (await loadCourses(conn, sbx)).find((c) => c.id === id)
    if (!before) throw notFound('找不到這門課程')
    const next = { ...before, ...patch }
    if (next.start + next.dur > 18) patch.dur = next.dur = 18 - next.start
    if (before.type === '選修') delete patch.students
    await assertCourseNames(conn, sbx, [next], [before.name])
    await assertRefs(conn, sbx, {
      teachers: patch.teacher ? [patch.teacher] : [],
      rooms: patch.room ? [patch.room] : [],
    })
    if (patch.students) await assertEnrolled(conn, sbx, before.term, patch.students)
    await updateCourse(conn, sbx, id, patch)
    const moved = !!patch.days || patch.start !== undefined || patch.dur !== undefined
    const detail = moved
      ? `${before.name} ${before.code} ${reason ?? '調整'}：${courseTime(before)} → ${courseTime(next)}`
      : `課程 ${before.name} ${before.code}${patch.room ? ' → 教室 ' + patch.room : ''}${patch.students ? `（學生 ${patch.students.length} 人）` : ''}`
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
    await audit(req, '刪除', `課程 ${names(rows)}`, conn)
  })
  res.json(await result(sbx, []))
})

/** 批次操作：發布草稿、更換教室、發送通知 */
coursesRouter.post('/batch', async (req, res) => {
  const v = body(req, courseBatchSchema)
  const sbx = req.sandbox!.id
  await tx(async (conn) => {
    if (v.action === 'publish') {
      const wait = await q<{ id: string }>(
        conn,
        "SELECT id FROM courses WHERE sandbox_id = ? AND id IN (?) AND status = '草稿' AND teacher_id IS NULL",
        [sbx, v.ids],
      )
      if (wait.length) throw conflict(`有 ${wait.length} 門課程還沒指派老師，指派後才能發布`)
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
        `發送課程異動通知（${v.ids.length} 門課程，學生與老師共 ${list.reduce((n, c) => n + c.students.length + (c.teacher ? 1 : 0), 0)} 位）`,
        conn,
      )
    }
  })
  res.json(await result(sbx, v.action === 'room' ? v.ids : []))
})
