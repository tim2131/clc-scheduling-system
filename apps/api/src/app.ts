import express, { Router } from 'express'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import helmet from 'helmet'
import { pinoHttp } from 'pino-http'
import { randomUUID } from 'node:crypto'
import { config } from './config'
import { pool } from './db/pool'
import { logger } from './lib/logger'
import { loadUser, requireAuth } from './middleware/auth'
import { csrfProtection } from './middleware/csrf'
import { errorHandler, notFoundHandler } from './middleware/error'
import { apiLimiter } from './middleware/rateLimit'
import { loadSandbox, requireSandbox } from './middleware/sandbox'
import { adminRouter } from './routes/admin'
import { authRouter } from './routes/auth'
import { bootstrapRouter } from './routes/bootstrap'
import { coursesRouter } from './routes/courses'
import { nextTermRouter } from './routes/nextterm'
import { roomsRouter } from './routes/rooms'
import { studentsRouter } from './routes/students'
import { teachersRouter } from './routes/teachers'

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
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  )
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
  authed.use(bootstrapRouter)
  authed.use(teachersRouter)
  authed.use(adminRouter)
  authed.use('/courses', coursesRouter)
  authed.use('/students', studentsRouter)
  authed.use('/rooms', roomsRouter)
  authed.use('/nextterm', nextTermRouter)
  api.use(authed)

  app.use('/api', api, notFoundHandler)
  app.use(errorHandler)
  return app
}
