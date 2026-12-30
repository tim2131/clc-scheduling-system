// 停課日：國定假日、颱風等，全中心共用。不補課，季別的結束日與週數不變
import { Router, type Request } from 'express'
import { holidaySchema, offLocked, offShort, offTeachers, type DayOff } from '@sched/shared'
import { exec, pool, tx, type Db } from '../db/pool'
import { audit } from '../lib/audit'
import { conflict, notFound } from '../lib/errors'
import { sandboxToday } from '../lib/time'
import { requireRole } from '../middleware/auth'
import { body } from '../middleware/validate'
import { notify, recall } from '../services/notices'
import { loadCourses, loadHolidays, loadTerms } from '../services/repo'

export const holidaysRouter = Router()
holidaysRouter.use(requireRole('admin'))

const slash = (d: string) => d.replaceAll('-', '/')
const label = (o: { start: string; end: string; name: string }) =>
  `${slash(o.start)}${o.start === o.end ? '' : '–' + slash(o.end)} ${o.name}`
const refOf = (id: number) => `off:${id}`

const state = async (req: Request) => ({ holidays: await loadHolidays(pool, req.sandbox!.id) })
/** 停課日碰到的季別、課程，用來找出當天有課的老師 */
async function context(db: Db, req: Request) {
  const sbx = req.sandbox!.id
  const terms = await loadTerms(db, sbx)
  const courses = await loadCourses(db, sbx)
  const holidays = await loadHolidays(db, sbx)
  const today = sandboxToday(req.sandbox!)
  return {
    holidays,
    today,
    locked: (o: DayOff | Omit<DayOff, 'id'>) => offLocked(terms, o, today),
    teachers: (o: DayOff | Omit<DayOff, 'id'>) => offTeachers(terms, courses, o),
  }
}
type Context = Awaited<ReturnType<typeof context>>
const pick = (c: Context, req: Request) => {
  const o = c.holidays.find((h) => h.id === Number(req.params.id))
  if (!o) throw notFound('找不到這個停課日')
  if (c.locked(o)) throw conflict('已經結束的季別只能查看，不能修改停課日')
  return o
}
function assertFree(c: Context, v: { start: string; end: string }, self?: number) {
  const hit = c.holidays.find((h) => h.id !== self && h.start <= v.end && v.start <= h.end)
  if (hit) throw conflict(`日期和「${hit.name}」重疊，請調整`)
}

holidaysRouter.post('/', async (req, res) => {
  const { notify: tell, ...v } = body(req, holidaySchema)
  const sbx = req.sandbox!.id
  let told = 0
  await tx(async (conn) => {
    const c = await context(conn, req)
    if (c.locked(v)) throw conflict('這段日期已經過去，不能再設定停課日')
    assertFree(c, v)
    const { insertId } = await exec(
      conn,
      'INSERT INTO holidays (sandbox_id, start_date, end_date, name, name_en) VALUES (?, ?, ?, ?, ?)',
      [sbx, v.start, v.end, v.name, v.en],
    )
    if (tell && v.end >= c.today) {
      const ids = c.teachers(v)
      told = ids.length
      await notify(conn, req.sandbox!, 'teacher', ids, {
        kind: '停課',
        title: `${offShort(v)} 停課通知：${v.name}`,
        body: '不補課，下次照原本的課表上課',
        sender: req.user!.name,
        ref: refOf(insertId),
      })
    }
    await audit(req, '系統設定', `新增停課日：${label(v)}`, conn)
  })
  res.status(201).json({ ...(await state(req)), told })
})

/** 改日期：先收回舊的通知；原本停課、改完要上課的老師通知恢復上課 */
holidaysRouter.put('/:id', async (req, res) => {
  const { notify: tell, ...v } = body(req, holidaySchema)
  let told = 0
  await tx(async (conn) => {
    const c = await context(conn, req)
    const old = pick(c, req)
    if (c.locked(v)) throw conflict('這段日期已經過去，不能再設定停課日')
    assertFree(c, v, old.id)
    await exec(conn, 'UPDATE holidays SET start_date = ?, end_date = ?, name = ?, name_en = ? WHERE id = ?', [
      v.start,
      v.end,
      v.name,
      v.en,
      old.id,
    ])
    await recall(conn, req.sandbox!.id, refOf(old.id))
    const moved = old.start !== v.start || old.end !== v.end
    if (tell && v.end >= c.today) {
      const ids = c.teachers(v)
      const back = moved ? c.teachers(old).filter((id) => !ids.includes(id)) : []
      told = ids.length
      await notify(conn, req.sandbox!, 'teacher', back, {
        kind: '停課',
        title: `${offShort(old)} 恢復上課`,
        body: '照原本的課表上課',
        sender: req.user!.name,
      })
      await notify(conn, req.sandbox!, 'teacher', ids, {
        kind: '停課',
        title: `${offShort(v)} 停課通知：${v.name}`,
        body: moved ? `原訂 ${offShort(old)} 停課，已改日期；不補課` : '不補課，下次照原本的課表上課',
        sender: req.user!.name,
        ref: refOf(old.id),
      })
    }
    await audit(req, '系統設定', `編輯停課日：${label(v)}`, conn)
  })
  res.json({ ...(await state(req)), told })
})

/** 刪除後當天恢復上課；還沒過的日子會通知有課的老師 */
holidaysRouter.delete('/:id', async (req, res) => {
  let told = 0
  await tx(async (conn) => {
    const c = await context(conn, req)
    const o = pick(c, req)
    await exec(conn, 'DELETE FROM holidays WHERE id = ?', [o.id])
    await recall(conn, req.sandbox!.id, refOf(o.id))
    if (o.end >= c.today) {
      const ids = c.teachers(o)
      told = ids.length
      await notify(conn, req.sandbox!, 'teacher', ids, {
        kind: '停課',
        title: `${offShort(o)} 恢復上課`,
        body: '照原本的課表上課',
        sender: req.user!.name,
      })
    }
    await audit(req, '系統設定', `刪除停課日：${label(o)}`, conn)
  })
  res.json({ ...(await state(req)), told })
})
