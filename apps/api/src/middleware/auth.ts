// 登入憑證：JWT 放在 httpOnly cookie，閒置過久自動失效；每次驗證都回資料庫確認帳號狀態
import jwt from 'jsonwebtoken'
import type { NextFunction, Request, Response } from 'express'
import type { Role } from '@sched/shared'
import { config } from '../config'
import { pool, q } from '../db/pool'
import { COOKIE, httpOnly } from '../lib/cookies'
import { forbidden, unauthorized } from '../lib/errors'

interface Claims {
  sub: string
  sbx: string
  ver: number
  iat: number
}

const IDLE_MS = () => config.SESSION_IDLE_MINUTES * 60e3

export function issueSession(res: Response, user: { id: number; token_version: number }, sbx: string) {
  const token = jwt.sign({ sbx, ver: user.token_version }, config.JWT_SECRET, {
    subject: String(user.id),
    expiresIn: config.SESSION_IDLE_MINUTES * 60,
    algorithm: 'HS256',
  })
  res.cookie(COOKIE.session, token, httpOnly(IDLE_MS()))
}

export const clearSession = (res: Response) => res.clearCookie(COOKIE.session, { path: '/' })

/** SET 欄位取回來是逗號分隔的字串 */
export const toRoles = (v: unknown) =>
  String(v ?? '')
    .split(',')
    .filter(Boolean) as Role[]

/** 有登入就帶出使用者，沒有也不擋 */
export async function loadUser(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE.session]
  if (!token || !req.sandbox) return next()
  let claims: Claims
  try {
    claims = jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'] }) as Claims
  } catch {
    clearSession(res)
    return next()
  }
  if (claims.sbx !== req.sandbox.id) return next()
  const [u] = await q(pool, 'SELECT * FROM users WHERE id = ? AND sandbox_id = ?', [Number(claims.sub), req.sandbox.id])
  if (!u || u.status !== '啟用' || u.token_version !== claims.ver) {
    clearSession(res)
    return next()
  }
  req.user = {
    id: u.id as number,
    username: u.username as string,
    name: u.name as string,
    roles: toRoles(u.roles),
    teacherId: (u.teacher_id as string) ?? null,
    studentId: (u.student_id as string) ?? null,
    mustChangePassword: !!u.must_change_pw,
  }
  // 滑動期限：超過 5 分鐘就換發，讓持續使用的人不會被登出
  if (Date.now() / 1000 - claims.iat > 300)
    issueSession(res, { id: req.user.id, token_version: claims.ver }, req.sandbox.id)
  next()
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) throw unauthorized()
  // 首次登入尚未改密碼時，只能呼叫改密碼與登出
  if (req.user.mustChangePassword) throw forbidden('請先變更密碼')
  next()
}

export const hasRole = (req: Request, ...roles: Role[]) => !!req.user?.roles.some((r) => roles.includes(r))

/** 只要有其中一種身分就放行（多種身分的權限合併） */
export const requireRole =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw unauthorized()
    if (!hasRole(req, ...roles)) throw forbidden()
    next()
  }
