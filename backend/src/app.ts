import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { env } from './config/env'
import { apiLimiter } from './middleware/rateLimit'
import { errorHandler, notFoundHandler } from './middleware/errorHandler'
import { authRouter } from './modules/auth/auth.routes'
import { chatRouter } from './modules/chat/chat.routes'
import { uploadsRouter } from './modules/uploads/uploads.routes'
import { usersRouter } from './modules/users/users.routes'
import { meetingsRouter } from './modules/meetings/meetings.routes'
import { sendSuccess } from './utils/apiResponse'
import { AppError } from './utils/appError'

export function createApp() {
  const app = express()

  app.set('trust proxy', env.TRUST_PROXY_HOPS)

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  )

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.corsOrigins.includes(origin)) {
          callback(null, true)
          return
        }
        callback(AppError.forbidden('Origin is not allowed', 'CORS_ORIGIN_DENIED'))
      },
      credentials: true,
    })
  )

  app.use(express.json({ limit: env.JSON_BODY_LIMIT }))
  app.use(express.urlencoded({ extended: true, limit: env.JSON_BODY_LIMIT }))
  app.use(cookieParser())
  app.use('/api', apiLimiter)

  app.get('/api/health', (_req, res) => {
    sendSuccess(res, {
      status: 'ok',
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
    })
  })

  app.use('/api/auth', authRouter)
  app.use('/api/users', usersRouter)
  app.use('/api/uploads', uploadsRouter)
  app.use('/api/conversations', chatRouter)
  app.use('/api/meetings', meetingsRouter)

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
