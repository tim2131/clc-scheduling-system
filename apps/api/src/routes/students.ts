import { Router } from 'express'
import {
  SLOT_CODES,
  studentBatchLevelSchema,
  studentCreateSchema,
  studentImportSchema,
  studentPatchSchema,
  type StudentCreate,
} from '@sched/shared'
import type { PoolConnection } from 'mysql2/promise'
import { exec, pool, q, tx } from '../db/pool'
import { audit } from '../lib/audit'
import { localNow } from '../lib/time'
import { forbidden, notFound } from '../lib/errors'
import { requireRole } from '../middleware/auth'
import { body, param } from '../middleware/validate'
import { notify } from '../services/notices'
import { loadStudents, nextId, toStudent } from '../services/repo'

const COLS: Record<string, [string, boolean]> = {
  zh: ['zh', false],
  en: ['en', false],
  nat: ['nat', false],
  level: ['level', false],
  type: ['type', false],
  special: ['special', false],
  code: ['pref_code', false],
  forced: ['forced', true],
  notes: ['notes', true],
  judge: ['judge', false],
  sug: ['sug', false],
  active: ['active', false],
  renew: ['renew', false],
}

const now = () => localNow().slice(0, 16)

async function insert(conn: PoolConnection, sbx: string, v: StudentCreate) {
  const id = await nextId(conn, 'students', sbx, 'S115', 4)
  await exec(
    conn,
    `INSERT INTO students (sandbox_id, id, zh, en, nat, level, sec, pref_code, type, gap, special, enroll, pref, forced, notes, tests,
       hours, attendance, history, judge, sug, active, entry, renew)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, NULL, '[]', ?, 0, 100, '[]', '尚未判定', ?, 1, '115年秋季班', ?)`,
    [
      sbx,
      id,
      v.zh,
      v.en,
      v.nat,
      v.level,
      Number(v.code[1]) || 1,
      v.code,
      v.type,
      v.special,
      now(),
      SLOT_CODES[v.code],
      JSON.stringify({ listen: 0, read: 0, total: 0 }),
      v.level === '—' ? 'A' : v.level,
      v.type === 'cont' ? '未回覆' : v.type === 'ret' ? '確定續讀' : '—',
    ],
  )
  return id
}

export const studentsRouter = Router()
// 老師可以判定級數、寫備註、同步；新增、匯入、停用只有管理者能做
const adminOnly = requireRole('admin')
studentsRouter.use(requireRole('admin', 'teacher'))

studentsRouter.post('/', adminOnly, async (req, res) => {
  const v = body(req, studentCreateSchema)
  const sbx = req.sandbox!.id
  const id = await tx(async (conn) => {
    const id = await insert(conn, sbx, v)
    await audit(req, '新增', `學生 ${v.zh}（${v.en}）`, conn)
    return id
  })
  res.status(201).json({ id, students: await loadStudents(pool, sbx) })
})

/** 匯入（前端已把 Excel／CSV 解析成資料列） */
studentsRouter.post('/import', adminOnly, async (req, res) => {
  const { rows } = body(req, studentImportSchema)
  const sbx = req.sandbox!.id
  await tx(async (conn) => {
    for (const r of rows) await insert(conn, sbx, r)
    await audit(req, '匯入', `匯入學生資料 ${rows.length} 筆`, conn)
  })
  res.status(201).json({ count: rows.length, students: await loadStudents(pool, sbx) })
})

studentsRouter.patch('/:id', async (req, res) => {
  const id = param(req, 'id')
  const v = body(req, studentPatchSchema)
  if (req.user!.role !== 'admin' && (v.active !== undefined || v.zh || v.en || v.type))
    throw forbidden('老師只能修改判定級數、備註與偏好時段')
  const sbx = req.sandbox!.id
  const keys = Object.keys(v).filter((k) => k in COLS)
  const [before] = await q(pool, 'SELECT level FROM students WHERE sandbox_id = ? AND id = ?', [sbx, id])
  if (keys.length) {
    const vals = keys.map((k) => {
      const x = (v as Record<string, unknown>)[k]
      return COLS[k]![1] ? (x === null ? null : JSON.stringify(x)) : typeof x === 'boolean' ? (x ? 1 : 0) : x
    })
    const extra = v.code ? ', pref = ?' : ''
    const r = await exec(
      pool,
      `UPDATE students SET ${keys.map((k) => `${COLS[k]![0]} = ?`).join(', ')}${extra} WHERE sandbox_id = ? AND id = ?`,
      [...vals, ...(v.code ? [SLOT_CODES[v.code]] : []), sbx, id],
    )
    if (!r.affectedRows) throw notFound('找不到這位學生')
  }
  const s = toStudent((await q(pool, 'SELECT * FROM students WHERE sandbox_id = ? AND id = ?', [sbx, id]))[0]!)
  const what =
    v.active === false
      ? '停用學生'
      : v.active === true && keys.length === 1
        ? '啟用學生'
        : v.judge === '已同步' && keys.length === 1
          ? '同步判定結果'
          : '修改學生資料'
  await audit(req, '修改', `${what}：${s.zh}`)
  // 級數改了就通知學生（學生端的「分班級數」也會跟著更新）
  if (v.level && before && before.level !== v.level)
    await notify(pool, sbx, 'student', [id], {
      kind: '分級',
      title: `分班級數更新：${v.level} 級`,
      body: `${req.user!.name} 老師完成級數判定，你的級數由 ${before.level} 調整為 ${v.level} 級，班級會依新的級數安排。`,
      sender: req.user!.name,
    })
  res.json({ student: s })
})

studentsRouter.post('/batch-level', async (req, res) => {
  const { ids, level } = body(req, studentBatchLevelSchema)
  const sbx = req.sandbox!.id
  const changed = (
    await q(pool, 'SELECT id FROM students WHERE sandbox_id = ? AND id IN (?) AND level <> ?', [sbx, ids, level])
  ).map((x) => x.id as string)
  await notify(pool, sbx, 'student', changed, {
    kind: '分級',
    title: `分班級數更新：${level} 級`,
    body: `${req.user!.name} 老師完成級數判定，你的級數調整為 ${level} 級，班級會依新的級數安排。`,
    sender: req.user!.name,
  })
  const r = await exec(pool, "UPDATE students SET level = ?, judge = '判定完成' WHERE sandbox_id = ? AND id IN (?)", [
    level,
    sbx,
    ids,
  ])
  await audit(req, '修改', `批次修改學生級數（${r.affectedRows} 筆）→ ${level} 級`)
  res.json({ students: await loadStudents(pool, sbx) })
})

/** 智慧判定：尚未判定的學生產生系統建議級數 */
studentsRouter.post('/judge', async (req, res) => {
  const sbx = req.sandbox!.id
  const r = await exec(pool, "UPDATE students SET judge = '待判定' WHERE sandbox_id = ? AND judge = '尚未判定'", [sbx])
  await audit(req, '修改', `智慧判定：產生建議級數（${r.affectedRows} 筆）`)
  res.json({ count: r.affectedRows, students: await loadStudents(pool, sbx) })
})

/** 判定完成的學生全部同步至系統 */
studentsRouter.post('/sync', async (req, res) => {
  const sbx = req.sandbox!.id
  const r = await exec(pool, "UPDATE students SET judge = '已同步' WHERE sandbox_id = ? AND judge = '判定完成'", [sbx])
  await audit(req, '修改', `同步判定完成之學生（${r.affectedRows} 筆）`)
  res.json({ count: r.affectedRows, students: await loadStudents(pool, sbx) })
})
