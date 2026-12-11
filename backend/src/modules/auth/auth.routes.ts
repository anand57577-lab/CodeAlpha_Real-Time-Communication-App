import { Router } from 'express'
import { authLimiter, otpLimiter } from '../../middleware/rateLimit'
import { validate } from '../../middleware/validate'
import * as authController from './auth.controller'
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resendOtpSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from './auth.validator'

export const authRouter = Router()

authRouter.post('/register', authLimiter, validate({ body: registerSchema }), authController.register)
authRouter.post('/verify-email', otpLimiter, validate({ body: verifyEmailSchema }), authController.verifyEmail)
authRouter.post('/resend-otp', otpLimiter, validate({ body: resendOtpSchema }), authController.resendOtp)
authRouter.post('/login', authLimiter, validate({ body: loginSchema }), authController.login)
authRouter.post('/refresh', authController.refresh)
authRouter.post('/logout', authController.logout)
authRouter.post(
  '/forgot-password',
  otpLimiter,
  validate({ body: forgotPasswordSchema }),
  authController.forgotPassword
)
authRouter.post(
  '/reset-password',
  otpLimiter,
  validate({ body: resetPasswordSchema }),
  authController.resetPassword
)
