// 教室借用：管理者登記、編輯、取消。課程優先，有課的時間不能借
import { Router, type Request } from 'express'
import { loanBlocks, loanSchema, loanTime, offShort, type Loan } from '@sched/shared'
import { exec, pool, tx, type Db } from '../db/pool'
import { audit } from '../lib/audit'
import { conflict, notFound } from '../lib/errors'
import { sandboxToday } from '../lib/time'
import { requireRole } from '../middleware/auth'
import { body } from '../middleware/validate'
import { loadCourses, loadHolidays, loadLoans, loadRooms, loadTerms } from '../services/repo'

export const loansRouter = Router()
loansRouter.use(requireRole('admin'))

const label = (o: Omit<Loan, 'id'>) => `${o.room} ${offShort(o)} ${loanTime(o)} ${o.who}`

async function book(db: Db, sbx: string) {
  const [terms, courses, holidays, loans, rooms] = await Promise.all([
    loadTerms(db, sbx),
    loadCourses(db, sbx),
    loadHolidays(db, sbx),
    loadLoans(db, sbx),
    loadRooms(db, sbx),
  ])
  return { terms, courses, holidays, loans, rooms }
}
/** 已經結束的借用只能查看 */
function pick(loans: Loan[], req: Request) {
  const o = loans.find((l) => l.id === Number(req.params.id))
  if (!o) throw notFound('找不到這筆借用')
  if (o.end < sandboxToday(req.sandbox!)) throw conflict('已經結束的借用只能查看')
  return o
}
const state = async (req: Request) => ({ loans: await loadLoans(pool, req.sandbox!.id) })

loansRouter.post('/', async (req, res) => {
  const v = body(req, loanSchema)
  const sbx = req.sandbox!.id
  let id = 0
  await tx(async (conn) => {
    if (v.start < sandboxToday(req.sandbox!)) throw conflict('借用日期不能早於今天')
    const why = loanBlocks(await book(conn, sbx), v)
    if (why.length) throw conflict(why[0]!)
    const r = await exec(
      conn,
      'INSERT INTO room_loans (sandbox_id, room_id, start_date, end_date, from_hour, to_hour, borrower, reason) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [sbx, v.room, v.start, v.end, v.from, v.to, v.who, v.why],
    )
    id = r.insertId
    await audit(req, '新增', `登記借用：${label(v)}`, conn)
  })
  res.status(201).json({ ...(await state(req)), id })
})

loansRouter.put('/:id', async (req, res) => {
  const v = body(req, loanSchema)
  const sbx = req.sandbox!.id
  await tx(async (conn) => {
    const b = await book(conn, sbx)
    const old = pick(b.loans, req)
    if (v.end < sandboxToday(req.sandbox!)) throw conflict('借用日期不能早於今天')
    const why = loanBlocks(b, v, old.id)
    if (why.length) throw conflict(why[0]!)
    await exec(
      conn,
      'UPDATE room_loans SET room_id = ?, start_date = ?, end_date = ?, from_hour = ?, to_hour = ?, borrower = ?, reason = ? WHERE id = ?',
      [v.room, v.start, v.end, v.from, v.to, v.who, v.why, old.id],
    )
    await audit(req, '修改', `編輯借用：${label(v)}`, conn)
  })
  res.json({ ...(await state(req)), id: Number(req.params.id) })
})

loansRouter.delete('/:id', async (req, res) => {
  await tx(async (conn) => {
    const o = pick(await loadLoans(conn, req.sandbox!.id), req)
    await exec(conn, 'DELETE FROM room_loans WHERE id = ?', [o.id])
    await audit(req, '刪除', `取消借用：${label(o)}`, conn)
  })
  res.json(await state(req))
})
