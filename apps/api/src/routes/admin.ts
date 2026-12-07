// 系統設定：帳號、日誌、排課規則
import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { randomBytes } from 'node:crypto'
import { accountCreateSchema, accountPatchSchema, settingsPatchSchema, type Account } from '@sched/shared'
import { exec, pool, q, type Row } from '../db/pool'
import { audit } from '../lib/audit'
import { badRequest, conflict, notFound } from '../lib/errors'
import { requireRole } from '../middleware/auth'
import { body } from '../middleware/validate'
import { loadSettings } from '../services/repo'
import { BCRYPT_COST } from '../services/sandbox'

const toAccount = (r: Row): Account => ({
  id: r.id as number,
  username: r.username as string,
  name: r.name as string,
  role: r.role as Account['role'],
  teacherId: (r.teacher_id as string) ?? null,
  status:
    r.status === '停用'
      ? '停用'
      : r.locked_until && new Date(String(r.locked_until).replace(' ', 'T') + 'Z').getTime() > Date.now()
        ? '鎖定中'
        : r.must_change_pw
          ? '首次登入待變更密碼'
          : '啟用',
  lastLoginAt: (r.last_login_at as string)?.slice(0, 16) ?? null,
})

const listAccounts = async (sbx: string) =>
  (await q(pool, "SELECT * FROM users WHERE sandbox_id = ? AND role <> 'student' ORDER BY id", [sbx])).map(toAccount)
const accountId = (raw: unknown) => {
  const n = Number(raw)
  if (!Number.isInteger(n) || n <= 0) throw badRequest('帳號編號不正確')
  return n
}

export const adminRouter = Router()

adminRouter.get('/accounts', requireRole('admin'), async (req, res) => {
  res.json({ accounts: await listAccounts(req.sandbox!.id) })
})

/** 新增帳號：產生一次性臨時密碼，首次登入必須變更 */
adminRouter.post('/accounts', requireRole('admin'), async (req, res) => {
  const v = body(req, accountCreateSchema)
  const sbx = req.sandbox!.id
  if ((await q(pool, 'SELECT 1 FROM users WHERE sandbox_id = ? AND username = ?', [sbx, v.username])).length)
    throw conflict('帳號已存在')
  const temp = randomBytes(9).toString('base64url') + '#1a'
  await exec(
    pool,
    'INSERT INTO users (sandbox_id, username, name, role, teacher_id, password_hash, must_change_pw) VALUES (?, ?, ?, ?, ?, ?, 1)',
    [sbx, v.username, v.name, v.role, v.role === 'teacher' ? v.teacherId : null, await bcrypt.hash(temp, BCRYPT_COST)],
  )
  await audit(req, '新增', `帳號 ${v.username}（${v.name}）`)
  res.status(201).json({ accounts: await listAccounts(sbx), tempPassword: temp })
})

adminRouter.patch('/accounts/:id', requireRole('admin'), async (req, res) => {
  const id = accountId(req.params.id)
  const v = body(req, accountPatchSchema)
  const sbx = req.sandbox!.id
  if (id === req.user!.id && (v.status === '停用' || v.role === 'teacher')) throw badRequest('不能停用或降級自己的帳號')
  const [u] = await q(pool, "SELECT * FROM users WHERE sandbox_id = ? AND id = ? AND role <> 'student'", [sbx, id])
  if (!u) throw notFound('找不到這個帳號')
  // 停用或變更權限時讓既有登入失效
  await exec(
    pool,
    'UPDATE users SET status = COALESCE(?, status), role = COALESCE(?, role), token_version = token_version + 1 WHERE id = ?',
    [v.status ?? null, v.role ?? null, id],
  )
  await audit(req, '修改', `帳號 ${u.username}${v.status ? ' → ' + v.status : ''}${v.role ? ' 權限 → ' + v.role : ''}`)
  res.json({ accounts: await listAccounts(sbx) })
})

/** 重設密碼：示範環境不寄信，直接解除鎖定並要求下次登入變更 */
adminRouter.post('/accounts/:id/reset-password', requireRole('admin'), async (req, res) => {
  const id = accountId(req.params.id)
  const sbx = req.sandbox!.id
  const [u] = await q(pool, "SELECT * FROM users WHERE sandbox_id = ? AND id = ? AND role <> 'student'", [sbx, id])
  if (!u) throw notFound('找不到這個帳號')
  await exec(pool, 'UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?', [id])
  await audit(req, '安全', `寄送密碼重設連結給 ${u.username}`)
  res.json({ accounts: await listAccounts(sbx), message: `已寄送密碼重設連結給 ${u.username}` })
})

adminRouter.get('/logs', requireRole('admin'), async (req, res) => {
  const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 200))
  const rows = await q(
    pool,
    'SELECT id, at, user_name, action, detail, ip FROM logs WHERE sandbox_id = ? ORDER BY at DESC, id DESC LIMIT ?',
    [req.sandbox!.id, limit],
  )
  res.json({
    logs: rows.map((r) => ({
      id: r.id,
      at: String(r.at).slice(0, 16),
      user: r.user_name,
      action: r.action,
      detail: r.detail,
      ip: r.ip,
    })),
  })
})

adminRouter.patch('/settings', requireRole('admin'), async (req, res) => {
  const v = body(req, settingsPatchSchema)
  const sbx = req.sandbox!.id
  const entries = Object.entries(v)
  if (entries.length)
    await exec(pool, 'INSERT INTO settings (sandbox_id, k, v) VALUES ? ON DUPLICATE KEY UPDATE v = VALUES(v)', [
      entries.map(([k, val]) => [sbx, k, JSON.stringify(val)]),
    ])
  if (v.sort) await audit(req, '修改', `學生排序規則 → ${v.sort}`)
  else if (v.idleMinutes) await audit(req, '修改', `閒置自動鎖定 → ${v.idleMinutes} 分鐘`)
  res.json({ settings: await loadSettings(pool, sbx) })
})
