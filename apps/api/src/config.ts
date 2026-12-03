// 環境變數集中在這裡驗證；缺少或格式錯誤時直接拒絕啟動
import { z } from 'zod'

const bool = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1')
  .optional()

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().url().default('mysql://sched:sched@127.0.0.1:3306/sched'),
  /** 簽發登入憑證的密鑰，正式環境至少 32 字元 */
  JWT_SECRET: z.string().min(16).default('dev-only-secret-change-me-please'),
  /** 允許跨網域呼叫 API 的前端網址，逗號分隔 */
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  /** 部署在反向代理後面時設為 1，才能取得真實 IP */
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  COOKIE_SECURE: bool,
  SANDBOX_TTL_HOURS: z.coerce.number().positive().default(24),
  MAX_SANDBOXES: z.coerce.number().int().positive().default(500),
  SESSION_IDLE_MINUTES: z.coerce.number().int().positive().default(120),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
})

const parsed = schema.safeParse(process.env)
if (!parsed.success) {
  console.error('環境變數設定錯誤：', z.prettifyError(parsed.error))
  process.exit(1)
}
const env = parsed.data

if (env.NODE_ENV === 'production' && (env.JWT_SECRET.length < 32 || env.JWT_SECRET.startsWith('dev-only'))) {
  console.error('正式環境必須設定至少 32 字元的 JWT_SECRET')
  process.exit(1)
}

export const config = {
  ...env,
  isProd: env.NODE_ENV === 'production',
  isTest: env.NODE_ENV === 'test',
  corsOrigins: env.CORS_ORIGINS.split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  cookieSecure: env.COOKIE_SECURE ?? env.NODE_ENV === 'production',
}
