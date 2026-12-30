// 季別行事曆：新增年度、遊學團梯次與團別、修改日期、刪除空的季別、示範用的模擬日期
import { Router, type Request } from 'express'
import {
  clockSchema,
  currentTerm,
  datesError,
  daysBetween,
  fixedHolidays,
  termDateError,
  termPatchSchema,
  tourSchema,
  yearDraft,
  yearError,
  yearSchema,
  type Term,
} from '@sched/shared'
import { exec, pool, q, tx, type Db } from '../db/pool'
import { audit } from '../lib/audit'
import { badRequest, conflict } from '../lib/errors'
import { localNow, sandboxToday } from '../lib/time'
import { requireRole } from '../middleware/auth'
import { body, termParam } from '../middleware/validate'
import { assertOpen, insertHolidays, loadHolidays, loadTerms } from '../services/repo'

export const termsRouter = Router()
termsRouter.use(requireRole('admin'))

const slash = (d: string) => d.replaceAll('-', '/')
const range = (t: { start: string; end: string }) => `${slash(t.start)}–${slash(t.end)}`
/** 12 月開課的算在下一個年度 */
const yearOf = (start: string) => Number(start.slice(0, 4)) + (start.slice(5, 7) === '12' ? 1 : 0)

/** 日期改變後本季可能跟著換：換了就留一筆紀錄 */
async function noteRoll(req: Request, db: Db, before: string) {
  const now = currentTerm(await loadTerms(db, req.sandbox!.id), sandboxToday(req.sandbox!)).id
  if (now !== before) await audit(req, '系統設定', `換季：${before} → ${now}`, db)
}
const state = async (req: Request) => ({
  terms: await loadTerms(pool, req.sandbox!.id),
  holidays: await loadHolidays(pool, req.sandbox!.id),
  today: sandboxToday(req.sandbox!),
  dayShift: req.sandbox!.dayShift,
})

/** 新增年度：一次建立四季班與暑期短期班，日期可以先改；日期固定的國定假日一起加入停課日 */
termsRouter.post('/year', async (req, res) => {
  const { year, terms: rows } = body(req, yearSchema)
  const sbx = req.sandbox!.id
  await tx(async (conn) => {
    const terms = await loadTerms(conn, sbx)
    const bad = yearError(terms, year, rows)
    if (bad) throw badRequest(bad[1])
    const program = new Map(yearDraft(terms, year).map((d) => [d.id, d.program]))
    const cur = currentTerm(terms, sandboxToday(req.sandbox!)).id
    await exec(conn, 'INSERT INTO terms (sandbox_id, id, program, year, start_date, end_date, weeks) VALUES ?', [
      rows.map((r) => [sbx, r.id, program.get(r.id), year, r.start, r.end, r.weeks]),
    ])
    const holidays = fixedHolidays(year, await loadHolidays(conn, sbx))
    await insertHolidays(conn, sbx, holidays)
    await audit(req, '系統設定', `新增 ${year} 年度：${rows.map((r) => r.id).join('、')}`, conn)
    await noteRoll(req, conn, cur)
  })
  res.status(201).json(await state(req))
})

/** 新增遊學團梯次 */
termsRouter.post('/tour', async (req, res) => {
  const v = body(req, tourSchema)
  const sbx = req.sandbox!.id
  await tx(async (conn) => {
    if ((await loadTerms(conn, sbx)).some((t) => t.id === v.name)) throw conflict(`「${v.name}」已經有了，請換一個名稱`)
    await insertTour(conn, sbx, { ...v, groups: v.groups.map(({ name, en }) => ({ name, en })) })
    await audit(req, '系統設定', `新增遊學團 ${v.name}（${range(v)}，${v.groups.length} 團）`, conn)
  })
  res.status(201).json(await state(req))
})
const insertTour = (
  db: Db,
  sbx: string,
  v: { name: string; en: string; start: string; end: string; weeks: number; groups: Term['groups'] },
) =>
  exec(
    db,
    `INSERT INTO terms (sandbox_id, id, program, year, start_date, end_date, weeks, name_en, class_groups)
     VALUES (?, ?, 'tour', ?, ?, ?, ?, ?, ?)`,
    [sbx, v.name, yearOf(v.start), v.start, v.end, v.weeks, v.en, JSON.stringify(v.groups)],
  )

/** 修改遊學團：改名時課程、學生一起更新；已經有學生的團別可以改名，不能移除 */
termsRouter.put('/tour/:id', async (req, res) => {
  const id = termParam(req)
  const v = body(req, tourSchema)
  const sbx = req.sandbox!.id
  await tx(async (conn) => {
    const terms = await loadTerms(conn, sbx)
    const old = assertOpen(terms, id, req.sandbox!)
    if (old.program !== 'tour') throw badRequest('這不是遊學團')
    if (v.name !== id && terms.some((t) => t.id === v.name)) throw conflict(`「${v.name}」已經有了，請換一個名稱`)
    const used = await q<{ special: string; n: number }>(
      conn,
      `SELECT s.special, COUNT(*) AS n FROM enrollments e JOIN students s ON s.sandbox_id = e.sandbox_id AND s.id = e.student_id
       WHERE e.sandbox_id = ? AND e.term_id = ? GROUP BY s.special`,
      [sbx, id],
    )
    const lost = used.find((u) => u.special && !v.groups.some((g) => (g.old ?? g.name) === u.special))
    if (lost) throw conflict(`「${lost.special}」已經有 ${lost.n} 位學生，可以改名，不能移除`)
    const groups = v.groups.map(({ name, en }) => ({ name, en }))
    if (v.name === id)
      await exec(
        conn,
        `UPDATE terms SET year = ?, start_date = ?, end_date = ?, weeks = ?, name_en = ?, class_groups = ?
         WHERE sandbox_id = ? AND id = ?`,
        [yearOf(v.start), v.start, v.end, v.weeks, v.en, JSON.stringify(groups), sbx, id],
      )
    else {
      await insertTour(conn, sbx, { ...v, groups })
      await exec(conn, 'UPDATE courses SET term = ? WHERE sandbox_id = ? AND term = ?', [v.name, sbx, id])
      for (const t of ['enrollments', 'student_requests'])
        await exec(conn, `UPDATE ${t} SET term_id = ? WHERE sandbox_id = ? AND term_id = ?`, [v.name, sbx, id])
      await exec(conn, 'UPDATE students SET entry = ? WHERE sandbox_id = ? AND entry = ?', [v.name, sbx, id])
      await exec(conn, 'DELETE FROM terms WHERE sandbox_id = ? AND id = ?', [sbx, id])
    }
    // 團別改名：一次換完，兩團互換名稱也不會混在一起
    const moved = v.groups.filter((g) => g.old && g.old !== g.name && used.some((u) => u.special === g.old))
    if (moved.length)
      await exec(
        conn,
        `UPDATE students s JOIN enrollments e ON e.sandbox_id = s.sandbox_id AND e.student_id = s.id AND e.term_id = ?
         SET s.special = CASE s.special ${moved.map(() => 'WHEN ? THEN ?').join(' ')} ELSE s.special END WHERE s.sandbox_id = ?`,
        [v.name, ...moved.flatMap((g) => [g.old, g.name]), sbx],
      )
    await audit(req, '系統設定', `遊學團 ${id}${v.name === id ? '' : ` → ${v.name}`}：${range(v)}`, conn)
  })
  res.json(await state(req))
})

/** 四季班、暑期短期班：只能改日期 */
termsRouter.patch('/:id', async (req, res) => {
  const id = termParam(req)
  const v = body(req, termPatchSchema)
  const sbx = req.sandbox!.id
  await tx(async (conn) => {
    const terms = await loadTerms(conn, sbx)
    assertOpen(terms, id, req.sandbox!)
    const bad = datesError(v) || termDateError(terms, { id, ...v })
    if (bad) throw badRequest(bad)
    const cur = currentTerm(terms, sandboxToday(req.sandbox!)).id
    await exec(conn, 'UPDATE terms SET start_date = ?, end_date = ?, weeks = ? WHERE sandbox_id = ? AND id = ?', [
      v.start,
      v.end,
      v.weeks,
      sbx,
      id,
    ])
    await audit(req, '系統設定', `季別行事曆：${id} ${range(v)}`, conn)
    await noteRoll(req, conn, cur)
  })
  res.json(await state(req))
})

/** 刪除季別：還沒有課程和學生的才能刪 */
termsRouter.delete('/:id', async (req, res) => {
  const id = termParam(req)
  const sbx = req.sandbox!.id
  await tx(async (conn) => {
    const terms = await loadTerms(conn, sbx)
    const t = assertOpen(terms, id, req.sandbox!)
    if (t.id === currentTerm(terms, sandboxToday(req.sandbox!)).id) throw conflict('本季不能刪除')
    const [{ n }] = await q<{ n: number }>(
      conn,
      `SELECT (SELECT COUNT(*) FROM courses WHERE sandbox_id = ? AND term = ?)
            + (SELECT COUNT(*) FROM enrollments WHERE sandbox_id = ? AND term_id = ?) AS n`,
      [sbx, id, sbx, id],
    )
    if (Number(n)) throw conflict(`${id}已經有課程或學生，不能刪除`)
    await exec(conn, 'DELETE FROM terms WHERE sandbox_id = ? AND id = ?', [sbx, id])
    await audit(req, '刪除', `季別 ${id}`, conn)
  })
  res.json(await state(req))
})

/** 示範用：把這個示範環境的日期改到某一天，看換季的效果 */
termsRouter.post('/clock', async (req, res) => {
  const { date } = body(req, clockSchema)
  const box = req.sandbox!
  const terms = await loadTerms(pool, box.id)
  const cur = currentTerm(terms, sandboxToday(box)).id
  const shift = date ? daysBetween(localNow().slice(0, 10), date) : 0
  if (Math.abs(shift) > 3660) throw badRequest('模擬日期請選十年內的日期')
  await exec(pool, 'UPDATE sandboxes SET day_shift = ? WHERE id = ?', [shift, box.id])
  box.dayShift = shift
  await noteRoll(req, pool, cur)
  res.json(await state(req))
})
