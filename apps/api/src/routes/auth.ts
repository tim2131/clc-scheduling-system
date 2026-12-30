import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { changePasswordSchema, DEMO_ACCOUNTS, loginSchema, profileSchema, unlockSchema, type Me } from '@sched/shared'
import { exec, pool, q, type Row } from '../db/pool'
import { audit } from '../lib/audit'
import { HttpError, unauthorized } from '../lib/errors'
import { sandboxNow } from '../lib/time'
import { clearSession, issueSession, toRoles } from '../middleware/auth'
import { issueCsrf } from '../middleware/csrf'
import { loginLimiter, sandboxLimiter } from '../middleware/rateLimit'
import { ensureSandbox, requireSandbox } from '../middleware/sandbox'
import { body } from '../middleware/validate'
import { BCRYPT_COST, resetSandbox, sandboxExpiresAt } from '../services/sandbox'

export const MAX_FAILED = 5
export const LOCK_MINUTES = 15
// 帳號不存在時也做一次比對，讓回應時間一致，無法藉此猜出有哪些帳號
const DUMMY_HASH = bcrypt.hashSync('timing-equalizer-not-a-password', 4)

const toMe = (u: Row): Me => ({
  username: u.username as string,
  name: u.name as string,
  roles: toRoles(u.roles),
  teacherId: (u.teacher_id as string) ?? null,
  studentId: (u.student_id as string) ?? null,
  mustChangePassword: !!u.must_change_pw,
})

const findUser = async (sbx: string, username: string) =>
  (await q(pool, 'SELECT * FROM users WHERE sandbox_id = ? AND username = ?', [sbx, username]))[0]

/** 比對密碼並處理連續失敗鎖定；成功回傳使用者 */
async function verifyPassword(sbx: string, username: string, password: string) {
  const u = await findUser(sbx, username)
  const lockedUntil = u?.locked_until ? new Date(String(u.locked_until).replace(' ', 'T') + 'Z') : null
  if (u && lockedUntil && lockedUntil.getTime() > Date.now()) {
    const min = Math.ceil((lockedUntil.getTime() - Date.now()) / 60e3)
    throw new HttpError(423, `密碼錯誤次數過多，帳號已暫時鎖定，請 ${min} 分鐘後再試`, 'LOCKED')
  }
  const ok = await bcrypt.compare(password, (u?.password_hash as string) ?? DUMMY_HASH)
  if (!u || !ok) {
    if (u) {
      const n = (u.failed_attempts as number) + 1
      if (n >= MAX_FAILED) {
        await exec(pool, 'UPDATE users SET failed_attempts = 0, locked_until = ? WHERE id = ?', [
          new Date(Date.now() + LOCK_MINUTES * 60e3),
          u.id,
        ])
        throw new HttpError(423, `密碼連續錯誤 ${MAX_FAILED} 次，帳號已鎖定 ${LOCK_MINUTES} 分鐘`, 'LOCKED')
      }
      await exec(pool, 'UPDATE users SET failed_attempts = ? WHERE id = ?', [n, u.id])
      throw unauthorized(`帳號或密碼錯誤（再錯 ${MAX_FAILED - n} 次將暫時鎖定）`)
    }
    throw unauthorized('帳號或密碼錯誤')
  }
  if (u.status !== '啟用') throw new HttpError(403, '此帳號已停用，請聯絡系統管理員', 'DISABLED')
  return u
}

const publicUser = ({ username, name, roles, teacherId, studentId, mustChangePassword }: Me): Me => ({
  username,
  name,
  roles,
  teacherId,
  studentId: studentId ?? null,
  mustChangePassword,
})

export const authRouter = Router()

/** 改過密碼的示範帳號：登入頁不能再帶入原本的示範密碼 */
async function demoAccounts(sbx: string) {
  const changed = await q(pool, 'SELECT username FROM users WHERE sandbox_id = ? AND pw_changed = 1', [sbx])
  const set = new Set(changed.map((u) => u.username))
  return DEMO_ACCOUNTS.map((a) => (set.has(a.username) ? { ...a, password: '' } : a))
}

/** 進站第一個呼叫：準備沙盒與 CSRF token，回傳目前登入狀態 */
authRouter.get('/session', sandboxLimiter, ensureSandbox, async (req, res) => {
  const csrf = issueCsrf(req, res)
  res.json({
    user: req.user ? publicUser(req.user) : null,
    csrf,
    sandbox: { expiresAt: sandboxExpiresAt(req.sandbox!.lastSeenAt), created: !!res.locals.sandboxCreated },
    demoAccounts: await demoAccounts(req.sandbox!.id),
  })
})

authRouter.post('/auth/login', requireSandbox, loginLimiter, async (req, res) => {
  const { username, password } = body(req, loginSchema)
  const u = await verifyPassword(req.sandbox!.id, username, password)
  await exec(pool, 'UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = ? WHERE id = ?', [
    sandboxNow(req.sandbox!),
    u.id,
  ])
  issueSession(res, u as { id: number; token_version: number }, req.sandbox!.id)
  req.user = { id: u.id as number, ...toMe(u) }
  await audit(req, '登入', `${u.name} 登入系統`)
  res.json({ user: toMe(u) })
})

authRouter.post('/auth/logout', requireSandbox, async (req, res) => {
  if (req.user) await audit(req, '登出', `${req.user.name} 登出系統`)
  clearSession(res)
  res.json({ ok: true })
})

/** 閒置鎖定後重新輸入密碼 */
authRouter.post('/auth/unlock', requireSandbox, loginLimiter, async (req, res) => {
  if (!req.user) throw unauthorized('登入已逾時，請重新登入')
  const { password } = body(req, unlockSchema)
  await verifyPassword(req.sandbox!.id, req.user.username, password)
  await exec(pool, 'UPDATE users SET failed_attempts = 0 WHERE id = ?', [req.user.id])
  res.json({ ok: true })
})

authRouter.post('/auth/password', requireSandbox, async (req, res) => {
  if (!req.user) throw unauthorized()
  const v = body(req, changePasswordSchema)
  await verifyPassword(req.sandbox!.id, req.user.username, v.current)
  const hash = await bcrypt.hash(v.next, BCRYPT_COST)
  // token_version + 1：其他裝置上的舊登入全部失效
  await exec(
    pool,
    'UPDATE users SET password_hash = ?, must_change_pw = 0, pw_changed = 1, reset_requested_at = NULL, failed_attempts = 0, token_version = token_version + 1 WHERE id = ?',
    [hash, req.user.id],
  )
  const [u] = await q(pool, 'SELECT * FROM users WHERE id = ?', [req.user.id])
  issueSession(res, u as { id: number; token_version: number }, req.sandbox!.id)
  await audit(req, '修改', '變更登入密碼')
  res.json({ user: toMe(u!) })
})

/** 個人設定：修改顯示名稱 */
authRouter.patch('/auth/profile', requireSandbox, async (req, res) => {
  if (!req.user) throw unauthorized()
  const { name } = body(req, profileSchema)
  await exec(pool, 'UPDATE users SET name = ? WHERE id = ?', [name, req.user.id])
  await audit(req, '修改', `顯示名稱改為 ${name}`)
  res.json({ user: publicUser({ ...req.user, name }) })
})

/** 忘記密碼：送出申請等管理者重設。不論帳號是否存在都回同樣訊息（避免被拿來試帳號） */
authRouter.post('/auth/forgot', requireSandbox, loginLimiter, async (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim().slice(0, 32) : ''
  const u = username ? await findUser(req.sandbox!.id, username) : undefined
  if (u && u.status === '啟用' && !toRoles(u.roles).includes('student')) {
    await exec(pool, 'UPDATE users SET reset_requested_at = COALESCE(reset_requested_at, ?) WHERE id = ?', [
      sandboxNow(req.sandbox!),
      u.id,
    ])
    await audit(req, '安全', `帳號 ${username} 申請重設密碼`)
  }
  res.json({ message: '已送出申請，管理者重設後會把臨時密碼交給你' })
})

/** 把自己的示範環境還原成初始資料 */
authRouter.post('/sandbox/reset', requireSandbox, async (req, res) => {
  await resetSandbox(req.sandbox!.id)
  clearSession(res)
  res.json({ ok: true })
})
