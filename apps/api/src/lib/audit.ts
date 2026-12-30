// 系統日誌：誰、何時、做了什麼（寫在沙盒自己的 logs 表）
import type { Request } from 'express'
import { exec, pool, type Db } from '../db/pool'
import { clientIp, maskIp } from './ip'
import { sandboxNow } from './time'

export async function audit(req: Request, action: string, detail: string, db: Db = pool) {
  const user = req.user?.name ?? '訪客'
  await exec(db, 'INSERT INTO logs (sandbox_id, at, user_name, action, detail, ip) VALUES (?, ?, ?, ?, ?, ?)', [
    req.sandbox!.id,
    sandboxNow(req.sandbox!),
    user.slice(0, 16),
    action.slice(0, 16),
    detail.slice(0, 255),
    maskIp(clientIp(req)),
  ])
}
