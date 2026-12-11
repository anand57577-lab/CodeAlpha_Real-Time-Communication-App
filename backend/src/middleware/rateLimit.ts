import rateLimit from 'express-rate-limit'
import { env } from '../config/env'

const skipInTest = () => env.isTest
const windowMs = env.RATE_LIMIT_WINDOW_MINUTES * 60 * 1000
const windowMinutes = env.RATE_LIMIT_WINDOW_MINUTES

export const apiLimiter = rateLimit({
  windowMs,
  limit: env.API_RATE_LIMIT,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: skipInTest,
  message: {
    success: false,
    message: 'Too many requests, please try again shortly.',
    code: 'RATE_LIMITED',
  },
})

export const authLimiter = rateLimit({
  windowMs,
  limit: env.AUTH_RATE_LIMIT,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: skipInTest,
  message: {
    success: false,
    message: `Too many authentication attempts. Please wait ${windowMinutes} minutes and try again.`,
    code: 'AUTH_RATE_LIMITED',
  },
})

export const otpLimiter = rateLimit({
  windowMs,
  limit: env.OTP_RATE_LIMIT,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: skipInTest,
  message: {
    success: false,
    message: 'Too many verification code requests. Please wait before trying again.',
    code: 'OTP_RATE_LIMITED',
  },
})
