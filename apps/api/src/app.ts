import express, { Router } from 'express'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import helmet from 'helmet'
import { pinoHttp } from 'pino-http'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { config } from './config'
import { pool } from './db/pool'
import { logger } from './lib/logger'
import { hasRole, loadUser, requireAuth } from './middleware/auth'
import { csrfProtection } from './middleware/csrf'
import { errorHandler, notFoundHandler } from './middleware/error'
import { forbidden } from './lib/errors'
import { apiLimiter } from './middleware/rateLimit'
import { loadSandbox, requireSandbox } from './middleware/sandbox'
import { adminRouter } from './routes/admin'
import { authRouter } from './routes/auth'
import { bootstrapRouter } from './routes/bootstrap'
import { coursesRouter } from './routes/courses'
import { ignoredRouter } from './routes/ignored'
import { importRouter } from './routes/import'
import { nextTermRouter } from './routes/nextterm'
import { roomsRouter } from './routes/rooms'
import { requestsRouter } from './routes/requests'
import { studentRouter } from './routes/student'
import { studentsRouter } from './routes/students'
import { subjectsRouter } from './routes/subjects'
import { teachersRouter } from './routes/teachers'
import { holidaysRouter } from './routes/holidays'
import { loansRouter } from './routes/loans'
import { termsRouter } from './routes/terms'

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', config.TRUST_PROXY)

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const id = randomUUID()
        res.setHeader('x-request-id', id)
        return id
      },
      autoLogging: { ignore: (req) => req.url === '/api/health' },
      // 只記錄必要欄位，不把 cookie、標頭寫進日誌
      serializers: {
        req: (req) => ({ id: req.id, method: req.method, url: req.url }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
    }),
  )
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          // 只有 HTTPS 部署才要求升級；本機 http://localhost 測試時不能加
          upgradeInsecureRequests: config.cookieSecure ? [] : null,
        },
      },
      strictTransportSecurity: config.cookieSecure ? { maxAge: 31536000, includeSubDomains: true } : false,
      crossOriginEmbedderPolicy: false,
    }),
  )
  // 正式環境一律走 HTTPS：反向代理轉進來的 http 請求直接導到 https（健康檢查除外）
  if (config.cookieSecure) {
    app.use((req, res, next) => {
      if (req.secure || req.path === '/api/health') return next()
      res.redirect(308, 'https://' + req.get('host') + req.originalUrl)
    })
  }
  app.use(cors({ origin: config.corsOrigins, credentials: true }))
  app.use(express.json({ limit: '1mb' }))
  app.use(cookieParser())

  app.get('/api/health', async (_req, res) => {
    await pool.query('SELECT 1')
    res.json({ ok: true })
  })

  const api = Router()
  api.use(apiLimiter, loadSandbox, loadUser, csrfProtection)
  api.use(authRouter)

  const authed = Router()
  authed.use(requireSandbox, requireAuth)
  // 學生帳號只能用 /my（自己的課表與申請）；其餘 API 一律擋下
  authed.use('/my', studentRouter)
  authed.use((req, _res, next) => {
    if (hasRole(req, 'student')) throw forbidden()
    next()
  })
  authed.use(bootstrapRouter)
  authed.use(teachersRouter)
  authed.use(adminRouter)
  authed.use('/courses', coursesRouter)
  authed.use('/students', studentsRouter)
  authed.use('/rooms', roomsRouter)
  authed.use('/subjects', subjectsRouter)
  authed.use('/nextterm', nextTermRouter)
  authed.use('/terms', termsRouter)
  authed.use('/holidays', holidaysRouter)
  authed.use('/loans', loansRouter)
  authed.use('/ignored', ignoredRouter)
  authed.use('/import', importRouter)
  authed.use('/requests', requestsRouter)
  api.use(authed)

  app.use('/api', api, notFoundHandler)

  // 正式環境：同一個伺服器提供前端，前後端同網域，cookie 與 CSRF 最單純
  const dist = config.WEB_DIST ? resolve(config.WEB_DIST) : null
  if (dist && existsSync(join(dist, 'index.html'))) {
    app.use(
      express.static(dist, {
        index: false,
        maxAge: '1y',
        immutable: true,
        setHeaders: (res, path) => path.endsWith('.html') && res.setHeader('Cache-Control', 'no-cache'),
      }),
    )
    // 前端路由（/calendar、/edit/C001…）都回傳 index.html
    app.get(/^\/(?!api\/).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache')
      res.sendFile(join(dist, 'index.html'))
    })
  }
  app.use(errorHandler)
  return app
}
