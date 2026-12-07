import { Router } from 'express'
import { teacherPatchSchema, teacherRemindSchema, teacherSchema, wishSchema } from '@sched/shared'
import { exec, pool, q, tx } from '../db/pool'
import { audit } from '../lib/audit'
import { forbidden, notFound } from '../lib/errors'
import { requireRole } from '../middleware/auth'
import { body, param } from '../middleware/validate'
import { notify } from '../services/notices'
import { loadTeachers, nextId, toTeacher } from '../services/repo'

const COLS: Record<string, [string, boolean]> = {
  name: ['name', false],
  title: ['title', false],
  type: ['type', false],
  base: ['base_hours', false],
  lv: ['levels', true],
  wishes: ['wishes', true],
  others: ['others', true],
  avail: ['avail', true],
  active: ['active', false],
}
const val = (k: string, v: unknown) =>
  COLS[k]![1] ? (v === null ? null : JSON.stringify(v)) : typeof v === 'boolean' ? (v ? 1 : 0) : v

async function update(sbx: string, id: string, patch: Record<string, unknown>) {
  const keys = Object.keys(patch).filter((k) => k in COLS)
  if (!keys.length) return
  const r = await exec(
    pool,
    `UPDATE teachers SET ${keys.map((k) => `${COLS[k]![0]} = ?`).join(', ')} WHERE sandbox_id = ? AND id = ?`,
    [...keys.map((k) => val(k, patch[k])), sbx, id],
  )
  if (!r.affectedRows) throw notFound('找不到這位教師')
}

const one = async (sbx: string, id: string) =>
  toTeacher((await q(pool, 'SELECT * FROM teachers WHERE sandbox_id = ? AND id = ?', [sbx, id]))[0]!)

export const teachersRouter = Router()

/** 老師填寫自己的開課志願與可上課時段 */
teachersRouter.put('/me/wishes', requireRole('teacher', 'admin'), async (req, res) => {
  const tid = req.user!.teacherId
  if (!tid) throw forbidden('此帳號未連結教師資料')
  const v = body(req, wishSchema)
  await update(req.sandbox!.id, tid, v)
  await audit(req, '更新', '個人開課志願與偏好時段')
  res.json({ teacher: await one(req.sandbox!.id, tid) })
})

/** 一鍵提醒填寫開課志願：老師在老師端的通知看得到 */
teachersRouter.post('/teachers/remind', requireRole('admin'), async (req, res) => {
  const { ids } = body(req, teacherRemindSchema)
  const sbx = req.sandbox!.id
  const list = (await q(pool, 'SELECT id, name FROM teachers WHERE sandbox_id = ? AND id IN (?) AND active = 1', [
    sbx,
    ids,
  ])) as {
    id: string
    name: string
  }[]
  await notify(
    pool,
    sbx,
    'teacher',
    list.map((t) => t.id),
    {
      kind: '提醒',
      title: '請填寫下一季開課志願與偏好時段',
      body: '排課作業即將開始，請到「開課志願與偏好時段」填寫第一到第三志願與可授課時段，排課時會依志願安排。',
      sender: req.user!.name,
    },
  )
  await audit(req, '通知', `提醒 ${list.length} 位老師填寫開課志願：${list.map((t) => t.name).join('、')}`)
  res.json({ count: list.length })
})

teachersRouter.post('/teachers', requireRole('admin'), async (req, res) => {
  const v = body(req, teacherSchema)
  const sbx = req.sandbox!.id
  const id = await tx(async (conn) => {
    const id = await nextId(conn, 'teachers', sbx, 'T', 3)
    await exec(
      conn,
      `INSERT INTO teachers (sandbox_id, id, name, title, type, base_hours, extra_hours, levels, wishes, others, avail, history, active)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, '[]', ?)`,
      [
        sbx,
        id,
        v.name,
        v.title,
        v.type,
        v.base,
        JSON.stringify(v.lv),
        v.wishes ? JSON.stringify(v.wishes) : null,
        JSON.stringify(v.others),
        JSON.stringify(v.avail),
        v.active ? 1 : 0,
      ],
    )
    await audit(req, '新增', `教師 ${v.name}`, conn)
    return id
  })
  res.status(201).json({ teacher: await one(sbx, id), teachers: await loadTeachers(pool, sbx) })
})

teachersRouter.patch('/teachers/:id', requireRole('admin'), async (req, res) => {
  const id = param(req, 'id')
  const v = body(req, teacherPatchSchema)
  const sbx = req.sandbox!.id
  await update(sbx, id, v)
  const t = await one(sbx, id)
  const what =
    v.active === false ? '停用教師' : v.active === true && Object.keys(v).length === 1 ? '啟用教師' : '修改教師資料'
  await audit(req, '修改', `${what}：${t.name}`)
  res.json({ teacher: t })
})
