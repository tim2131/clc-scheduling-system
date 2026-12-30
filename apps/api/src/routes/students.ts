// 學生：基本資料在 students，每一季的級數、時段、判定紀錄在 enrollments
import { Router } from 'express'
import {
  fillSeats,
  judgeSchema,
  judgeUndoSchema,
  levelName,
  studentCreateSchema,
  studentPatchSchema,
  syncSchema,
} from '@sched/shared'
import { exec, pool, tx } from '../db/pool'
import { audit } from '../lib/audit'
import { badRequest, notFound } from '../lib/errors'
import { sandboxNow } from '../lib/time'
import { requireRole } from '../middleware/auth'
import { body, param } from '../middleware/validate'
import { notify } from '../services/notices'
import { setStudents } from '../services/courses'
import { loadCourses, loadRooms, loadStudent, loadStudents, pickOpenTerm } from '../services/repo'
import { insertStudent } from '../services/students'

/** 欄位 → [資料表, 欄位名, 是否為 JSON] */
const COLS: Record<string, ['students' | 'enrollments', string, boolean]> = {
  zh: ['students', 'zh', false],
  en: ['students', 'en', false],
  nat: ['students', 'nat', false],
  special: ['students', 'special', false],
  notes: ['students', 'notes', true],
  active: ['students', 'active', false],
  type: ['enrollments', 'type', false],
  code: ['enrollments', 'slot_code', false],
  forced: ['enrollments', 'forced', true],
  renew: ['enrollments', 'renew', false],
  prefs: ['enrollments', 'prefs', true],
}

export const studentsRouter = Router()
const adminOnly = requireRole('admin')
/** 級數由分班老師和管理者判定，一般老師不能改 */
const canJudge = requireRole('admin', 'placer')

studentsRouter.post('/', adminOnly, async (req, res) => {
  const v = body(req, studentCreateSchema)
  const sbx = req.sandbox!.id
  const term = await pickOpenTerm(pool, req.sandbox!, req.query.term)
  const id = await tx(async (conn) => {
    const id = await insertStudent(conn, req.sandbox!, term, v)
    await audit(req, '新增', `學生 ${v.zh}（${v.en}）・${term.id}`, conn)
    return id
  })
  res.status(201).json({ id, students: await loadStudents(pool, sbx, term.id) })
})

studentsRouter.patch('/:id', adminOnly, async (req, res) => {
  const id = param(req, 'id')
  const v = body(req, studentPatchSchema)
  const sbx = req.sandbox!.id
  const term = await pickOpenTerm(pool, req.sandbox!, req.query.term)
  const keys = Object.keys(v).filter((k) => k in COLS)
  await tx(async (conn) => {
    if (!(await loadStudent(conn, sbx, term.id, id))) throw notFound('找不到這位學生')
    for (const table of ['students', 'enrollments'] as const) {
      const ks = keys.filter((k) => COLS[k]![0] === table)
      if (!ks.length) continue
      const vals = ks.map((k) => {
        const x = (v as Record<string, unknown>)[k]
        return COLS[k]![2] ? (x === null ? null : JSON.stringify(x)) : typeof x === 'boolean' ? (x ? 1 : 0) : x
      })
      const where = table === 'students' ? 'id = ?' : 'student_id = ? AND term_id = ?'
      await exec(
        conn,
        `UPDATE ${table} SET ${ks.map((k) => `${COLS[k]![1]} = ?`).join(', ')} WHERE sandbox_id = ? AND ${where}`,
        [...vals, sbx, id, ...(table === 'students' ? [] : [term.id])],
      )
    }
  })
  const s = (await loadStudent(pool, sbx, term.id, id))!
  const what = v.active === false ? '停用學生' : v.active === true && keys.length === 1 ? '啟用學生' : '修改學生資料'
  await audit(req, '修改', `${what}：${s.zh}`)
  res.json({ student: s })
})

/** 自動編班：把已判定級數、還沒編班的學生排進剩下的名額（新生分批匯入後使用） */
studentsRouter.post('/place', adminOnly, async (req, res) => {
  const sbx = req.sandbox!.id
  const term = await pickOpenTerm(pool, req.sandbox!, req.query.term)
  if (term.program === 'tour') throw badRequest('遊學團以團為單位排課，不用自動編班')
  const out = await tx(async (conn) => {
    const [courses, students, rooms] = [
      await loadCourses(conn, sbx),
      await loadStudents(conn, sbx, term.id),
      await loadRooms(conn, sbx),
    ]
    const r = fillSeats(courses, students, rooms, term.id)
    const by = new Map<string, string[]>()
    for (const { course, student } of r.added) by.set(course.id, [...(by.get(course.id) ?? []), student.id])
    for (const [id, add] of by)
      await setStudents(conn, sbx, id, [...courses.find((c) => c.id === id)!.students, ...add])
    if (r.added.length)
      await audit(req, '排課異動', `自動編班：${r.added.length} 位學生排進 ${by.size} 個班・${term.id}`, conn)
    return { count: r.added.length, none: r.none.length, ungraded: r.ungraded }
  })
  res.json({ ...out, courses: await loadCourses(pool, sbx) })
})

/** 判定級數（單筆、批次、套用系統建議共用）；和系統建議不同時必須填原因 */
studentsRouter.post('/level', canJudge, async (req, res) => {
  const { ids, level, why } = body(req, judgeSchema)
  const sbx = req.sandbox!.id
  const term = await pickOpenTerm(pool, req.sandbox!, req.query.term)
  if (term.program === 'tour') throw badRequest('遊學團不分級')
  const undo = await tx(async (conn) => {
    const picked = (await loadStudents(conn, sbx, term.id)).filter((s) => ids.includes(s.id))
    if (picked.length !== new Set(ids).size) throw notFound('有學生不在這一季的名單，請重新整理')
    if (level !== 'sug' && !why && picked.some((s) => s.sug !== level))
      throw badRequest('和系統建議不同時，請填寫改判原因')
    const at = sandboxNow(req.sandbox!)
    const by = req.user!.name.slice(0, 16)
    for (const s of picked) {
      const to = level === 'sug' ? s.sug : level
      await exec(
        conn,
        `UPDATE enrollments SET level = ?, judge = '判定完成', judged_by = ?, judged_at = ?, judge_reason = ?
         WHERE sandbox_id = ? AND term_id = ? AND student_id = ?`,
        [to, by, at, to === s.sug ? '' : why, sbx, term.id, s.id],
      )
      // 級數改了就通知學生（學生端的「分班級數」也會跟著更新）
      if (to !== s.level)
        await notify(conn, req.sandbox!, 'student', [s.id], {
          kind: '分級',
          title: `分班級數更新：${to} 級`,
          body: `${by} 老師完成級數判定，你的級數${s.level === '—' ? '為' : `由 ${s.level} 級調整為`} ${to} 級，班級會依新的級數安排。`,
          sender: by,
        })
    }
    const one = picked.length === 1 ? picked[0]! : null
    await audit(
      req,
      '修改',
      `${one ? `判定級數：${one.zh} → ${levelName(level === 'sug' ? one.sug : level)}` : `批次判定學生級數（${picked.length} 位）→ ${level === 'sug' ? '各自的系統建議' : level + ' 級'}`}${why ? `，原因：${why}` : ''}`,
      conn,
    )
    return picked.map(({ id, level, judge, judgeBy, judgeAt, judgeWhy }) => ({
      id,
      level,
      judge,
      judgeBy,
      judgeAt,
      judgeWhy,
    }))
  })
  res.json({ students: await loadStudents(pool, sbx, term.id), undo })
})

/** 復原剛才的判定 */
studentsRouter.post('/level/undo', canJudge, async (req, res) => {
  const { rows } = body(req, judgeUndoSchema)
  const sbx = req.sandbox!.id
  const term = await pickOpenTerm(pool, req.sandbox!, req.query.term)
  await tx(async (conn) => {
    for (const r of rows)
      await exec(
        conn,
        `UPDATE enrollments SET level = ?, judge = ?, judged_by = ?, judged_at = ?, judge_reason = ?
         WHERE sandbox_id = ? AND term_id = ? AND student_id = ?`,
        [r.level, r.judge, r.judgeBy, r.judgeAt, r.judgeWhy, sbx, term.id, r.id],
      )
    await audit(req, '修改', `復原級數判定（${rows.length} 位）`, conn)
  })
  res.json({ students: await loadStudents(pool, sbx, term.id) })
})

/** 智慧判定：尚未判定的學生產生系統建議級數 */
studentsRouter.post('/judge', canJudge, async (req, res) => {
  const sbx = req.sandbox!.id
  const term = await pickOpenTerm(pool, req.sandbox!, req.query.term)
  const r = await exec(
    pool,
    "UPDATE enrollments SET judge = '待判定' WHERE sandbox_id = ? AND term_id = ? AND judge = '尚未判定'",
    [sbx, term.id],
  )
  await audit(req, '修改', `智慧判定：產生建議級數（${r.affectedRows} 筆）`)
  res.json({ count: r.affectedRows, students: await loadStudents(pool, sbx, term.id) })
})

/** 判定完成的學生同步至系統（可指定學生） */
studentsRouter.post('/sync', canJudge, async (req, res) => {
  const { ids } = body(req, syncSchema)
  const sbx = req.sandbox!.id
  const term = await pickOpenTerm(pool, req.sandbox!, req.query.term)
  const r = await exec(
    pool,
    `UPDATE enrollments SET judge = '已同步' WHERE sandbox_id = ? AND term_id = ? AND judge = '判定完成' AND level <> '—'
     ${ids ? 'AND student_id IN (?)' : ''}`,
    [sbx, term.id, ...(ids ? [ids] : [])],
  )
  if (r.affectedRows) await audit(req, '修改', `同步判定完成之學生（${r.affectedRows} 筆）`)
  res.json({ count: r.affectedRows, students: await loadStudents(pool, sbx, term.id) })
})
