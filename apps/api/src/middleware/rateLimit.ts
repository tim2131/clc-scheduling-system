import rateLimit from 'express-rate-limit'
import { config } from '../config'

const message = (msg: string) => ({ error: { code: 'RATE_LIMIT', message: msg } })
const skip = () => config.isTest

/** 全部 API：每個 IP 每分鐘 300 次 */
export const apiLimiter = rateLimit({
  windowMs: 60e3,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: message('請求太頻繁，請稍後再試'),
  skip,
})

/** 登入：每個 IP 每 15 分鐘 20 次（帳號另有連續失敗鎖定） */
export const loginLimiter = rateLimit({
  windowMs: 15 * 60e3,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: message('登入嘗試次數過多，請 15 分鐘後再試'),
  skip,
})

/** 建立沙盒：每個 IP 每小時 30 個 */
export const sandboxLimiter = rateLimit({
  windowMs: 60 * 60e3,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: message('建立示範環境太頻繁，請稍後再試'),
  skip: (req) => skip() || !!req.sandbox,
})
