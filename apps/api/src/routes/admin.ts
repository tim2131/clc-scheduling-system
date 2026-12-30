// 系統設定：帳號、日誌、排課規則
import { Router } from 'express'
import bcrypt from 'bcryptjs'
import {
  accountCreateSchema,
  accountPatchSchema,
  ROLES,
  settingsPatchSchema,
  STUDENT_SORTS,
  type Account,
  type StaffRole,
} from '@sched/shared'
import { exec, pool, q, type Row } from '../db/pool'
import { audit } from '../lib/audit'
import { badRequest, conflict, notFound } from '../lib/errors'
import { tempPassword } from '../lib/password'
import { requireRole, toRoles } from '../middleware/auth'
import { body } from '../middleware/validate'
import { loadSettings } from '../services/repo'
import { BCRYPT_COST } from '../services/sandbox'

const toAccount = (r: Row): Account => ({
  id: r.id as number,
  username: r.username as string,
  name: r.name as string,
  roles: toRoles(r.roles) as Account['roles'],
  teacherId: (r.teacher_id as string) ?? null,
  status:
    r.status === '停用'
      ? '停用'
      : r.locked_until && new Date(String(r.locked_until).replace(' ', 'T') + 'Z').getTime() > Date.now()
        ? '鎖定中'
        : r.must_change_pw
          ? '首次登入待變更密碼'
          : '啟用',
  resetRequested: r.status !== '停用' && !!r.reset_requested_at,
  lastLoginAt: (r.last_login_at as string)?.slice(0, 16) ?? null,
})

const listAccounts = async (sbx: string) =>
  (
    await q(pool, "SELECT * FROM users WHERE sandbox_id = ? AND FIND_IN_SET('student', roles) = 0 ORDER BY id", [sbx])
  ).map(toAccount)
const roleNames = (l: StaffRole[]) => l.map((r) => ROLES[r]).join('、')
const accountId = (raw: unknown) => {
  const n = Number(raw)
  if (!Number.isInteger(n) || n <= 0) throw badRequest('帳號編號不正確')
  return n
}

async function assertTeacher(sbx: string, id: string) {
  if (!(await q(pool, 'SELECT 1 FROM teachers WHERE sandbox_id = ? AND id = ?', [sbx, id])).length)
    throw badRequest('找不到對應的教師資料')
}

export const adminRouter = Router()

adminRouter.get('/accounts', requireRole('admin'), async (req, res) => {
  res.json({ accounts: await listAccounts(req.sandbox!.id) })
})

/** 新增帳號：產生一次性臨時密碼，首次登入必須變更 */
adminRouter.post('/accounts', requireRole('admin'), async (req, res) => {
  const v = body(req, accountCreateSchema)
  const sbx = req.sandbox!.id
  if (v.roles.includes('teacher')) {
    if (!v.teacherId) throw badRequest('「老師」身分要選擇對應的教師資料')
    await assertTeacher(sbx, v.teacherId)
  }
  if ((await q(pool, 'SELECT 1 FROM users WHERE sandbox_id = ? AND username = ?', [sbx, v.username])).length)
    throw conflict('帳號已存在')
  const temp = tempPassword()
  await exec(
    pool,
    'INSERT INTO users (sandbox_id, username, name, roles, teacher_id, password_hash, must_change_pw) VALUES (?, ?, ?, ?, ?, ?, 1)',
    [
      sbx,
      v.username,
      v.name,
      v.roles.join(','),
      v.roles.includes('teacher') ? v.teacherId : null,
      await bcrypt.hash(temp, BCRYPT_COST),
    ],
  )
  await audit(req, '新增', `帳號 ${v.username}（${v.name}・${roleNames(v.roles)}）`)
  res.status(201).json({ accounts: await listAccounts(sbx), tempPassword: temp })
})

adminRouter.patch('/accounts/:id', requireRole('admin'), async (req, res) => {
  const id = accountId(req.params.id)
  const v = body(req, accountPatchSchema)
  const sbx = req.sandbox!.id
  if (id === req.user!.id && (v.status === '停用' || (v.roles && !v.roles.includes('admin'))))
    throw badRequest('不能停用自己的帳號，或移除自己的管理者身分')
  const [u] = await q(
    pool,
    "SELECT * FROM users WHERE sandbox_id = ? AND id = ? AND FIND_IN_SET('student', roles) = 0",
    [sbx, id],
  )
  if (!u) throw notFound('找不到這個帳號')
  const roles = v.roles ?? (toRoles(u.roles) as StaffRole[])
  const teacherId = v.teacherId === undefined ? ((u.teacher_id as string) ?? null) : v.teacherId
  if (roles.includes('teacher') && !teacherId) throw badRequest('「老師」身分要選擇對應的教師資料')
  if (teacherId) await assertTeacher(sbx, teacherId)
  // 停用或變更身分時讓既有登入失效；自己的登入保留
  const rolesChanged = !!v.roles && [...v.roles].sort().join() !== (toRoles(u.roles) as string[]).sort().join()
  const statusChanged = !!v.status && v.status !== (u.status === '停用' ? '停用' : '啟用')
  const kick = id !== req.user!.id && (rolesChanged || statusChanged) ? 1 : 0
  await exec(
    pool,
    'UPDATE users SET status = COALESCE(?, status), roles = ?, teacher_id = ?, name = COALESCE(?, name), token_version = token_version + ? WHERE id = ?',
    [
      statusChanged ? v.status! : null,
      roles.join(','),
      roles.includes('teacher') ? teacherId : null,
      v.name ?? null,
      kick,
      id,
    ],
  )
  await audit(
    req,
    '修改',
    `帳號 ${u.username}${statusChanged ? ' → ' + v.status : ''}${rolesChanged ? ' 身分 → ' + roleNames(roles) : ''}`,
  )
  res.json({ accounts: await listAccounts(sbx) })
})

/** 重設密碼：不寄信，直接給管理者一組臨時密碼轉交本人；原本的密碼和登入立刻失效，下次登入必須變更 */
adminRouter.post('/accounts/:id/reset-password', requireRole('admin'), async (req, res) => {
  const id = accountId(req.params.id)
  const sbx = req.sandbox!.id
  if (id === req.user!.id) throw badRequest('自己的密碼請用右上角帳號選單的「變更密碼」修改')
  const [u] = await q(
    pool,
    "SELECT * FROM users WHERE sandbox_id = ? AND id = ? AND FIND_IN_SET('student', roles) = 0",
    [sbx, id],
  )
  if (!u) throw notFound('找不到這個帳號')
  const temp = tempPassword()
  await exec(
    pool,
    `UPDATE users SET password_hash = ?, must_change_pw = 1, pw_changed = 1, reset_requested_at = NULL,
       failed_attempts = 0, locked_until = NULL, token_version = token_version + 1 WHERE id = ?`,
    [await bcrypt.hash(temp, BCRYPT_COST), id],
  )
  await audit(req, '安全', `重設 ${u.username} 的密碼`)
  res.json({ accounts: await listAccounts(sbx), tempPassword: temp })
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
  const { openDecisions, openSubjects, ...v } = body(req, settingsPatchSchema)
  const sbx = req.sandbox!.id
  const entries = Object.entries(v)
  if (openDecisions) {
    // 只更新有帶的時段；空字串代表改回「尚未決定」
    const old = await loadSettings(pool, sbx)
    const all = { ...old.openDecisions, ...openDecisions }
    entries.push(['openDecisions', Object.fromEntries(Object.entries(all).filter(([, d]) => d))] as never)
    // 課程名稱只跟著「開幾班」的決定走；改成不開班、併入或清除就一起拿掉
    const names = { ...old.openSubjects, ...openSubjects }
    entries.push([
      'openSubjects',
      Object.fromEntries(Object.entries(names).filter(([k]) => /^\d$/.test(all[k] ?? ''))),
    ] as never)
  }
  if (entries.length)
    await exec(pool, 'INSERT INTO settings (sandbox_id, k, v) VALUES ? ON DUPLICATE KEY UPDATE v = VALUES(v)', [
      entries.map(([k, val]) => [sbx, k, JSON.stringify(val)]),
    ])
  const label = (k: string) => {
    const [term, level, code] = k.split('|')
    return `${term} ${level}級 時段${code}`
  }
  if (v.sort) await audit(req, '系統設定', `學生排序規則 → ${STUDENT_SORTS[v.sort]}`)
  else if (v.idleMinutes) await audit(req, '系統設定', `閒置自動鎖定 → ${v.idleMinutes} 分鐘`)
  else if (v.autoAssign !== undefined || v.regradeGap !== undefined) await audit(req, '系統設定', '下一季自動分配規則')
  else if (openDecisions) {
    const keys = Object.keys(openDecisions)
    if (keys.length)
      await audit(req, '修改', `開班決定：${label(keys[0]!)}${keys.length > 1 ? ` 等 ${keys.length} 個時段` : ''}`)
  }
  res.json({ settings: await loadSettings(pool, sbx) })
})
