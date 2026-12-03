import { Router } from 'express'
import { roomPatchSchema, roomSchema } from '@sched/shared'
import { exec, pool, q } from '../db/pool'
import { audit } from '../lib/audit'
import { conflict, notFound } from '../lib/errors'
import { requireRole } from '../middleware/auth'
import { body, param } from '../middleware/validate'
import { loadRooms, toRoom } from '../services/repo'

const COLS: Record<string, string> = {
  name: 'name',
  cap: 'cap',
  bld: 'bld',
  eq: 'equipment',
  open: 'open_hours',
  st: 'status',
}

export const roomsRouter = Router()
roomsRouter.use(requireRole('admin'))

roomsRouter.post('/', async (req, res) => {
  const v = body(req, roomSchema)
  const sbx = req.sandbox!.id
  const exists = await q(pool, 'SELECT 1 FROM rooms WHERE sandbox_id = ? AND id = ?', [sbx, v.id])
  if (exists.length) throw conflict(`教室代碼 ${v.id} 已存在`)
  await exec(
    pool,
    'INSERT INTO rooms (sandbox_id, id, name, cap, bld, equipment, open_hours, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [sbx, v.id, v.name, v.cap, v.bld, JSON.stringify(v.eq), v.open, v.st],
  )
  await audit(req, '新增', `教室 ${v.name}`)
  res.status(201).json({ rooms: await loadRooms(pool, sbx) })
})

roomsRouter.patch('/:id', async (req, res) => {
  const id = param(req, 'id')
  const v = body(req, roomPatchSchema)
  const sbx = req.sandbox!.id
  const keys = Object.keys(v).filter((k) => k in COLS)
  if (keys.length) {
    const r = await exec(
      pool,
      `UPDATE rooms SET ${keys.map((k) => `${COLS[k]} = ?`).join(', ')} WHERE sandbox_id = ? AND id = ?`,
      [...keys.map((k) => (k === 'eq' ? JSON.stringify(v.eq) : (v as Record<string, unknown>)[k])), sbx, id],
    )
    if (!r.affectedRows) throw notFound('找不到這間教室')
  }
  const room = toRoom((await q(pool, 'SELECT * FROM rooms WHERE sandbox_id = ? AND id = ?', [sbx, id]))[0]!)
  await audit(req, '修改', v.st && keys.length === 1 ? `教室 ${room.name} 狀態 → ${v.st}` : `教室 ${room.name} 資料`)
  res.json({ room })
})
