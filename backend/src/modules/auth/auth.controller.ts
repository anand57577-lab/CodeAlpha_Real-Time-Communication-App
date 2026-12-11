import type { NextFunction, Request, Response } from 'express'
import { env } from '../../config/env'
import { sendCreated, sendSuccess } from '../../utils/apiResponse'
import * as authService from './auth.service'

const REFRESH_COOKIE_NAME = 'meetly_refresh_token'

function getRefreshCookieOptions(maxAgeMs: number) {
  return {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: (env.isProduction ? 'none' : 'lax') as 'none' | 'lax',
    path: '/api/auth',
    maxAge: maxAgeMs,
  }
}

export async function register(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.registerUser(req.body)
    sendCreated(res, result, 'Registration successful. Please verify your email.')
  } catch (err) {
    next(err)
  }
}

export async function verifyEmail(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.verifyEmailOtp(req.body)
    sendSuccess(res, result, 'Email verified successfully.')
  } catch (err) {
    next(err)
  }
}

export async function resendOtp(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.resendVerificationOtp(req.body.email)
    sendSuccess(res, result, 'If your account requires verification, a new code has been sent.')
  } catch (err) {
    next(err)
  }
}

export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.loginUser(req.body, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    })
    res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions(result.refreshTtlMs))
    sendSuccess(
      res,
      {
        accessToken: result.accessToken,
        user: result.user,
      },
      'Signed in successfully.'
    )
  } catch (err) {
    next(err)
  }
}

export async function refresh(req: Request, res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined
    const result = await authService.refreshSession(token, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    })
    res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions(result.refreshTtlMs))
    sendSuccess(res, {
      accessToken: result.accessToken,
      user: result.user,
    })
  } catch (err) {
    res.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: true,
      secure: env.isProduction,
      sameSite: env.isProduction ? 'none' : 'lax',
      path: '/api/auth',
    })
    next(err)
  }
}

export async function logout(req: Request, res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined
    await authService.logoutSession(token)
    res.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: true,
      secure: env.isProduction,
      sameSite: env.isProduction ? 'none' : 'lax',
      path: '/api/auth',
    })
    sendSuccess(res, { loggedOut: true }, 'Signed out successfully.')
  } catch (err) {
    next(err)
  }
}

export async function forgotPassword(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.requestPasswordReset(req.body.email)
    sendSuccess(res, result, 'If the account exists, password reset instructions have been sent.')
  } catch (err) {
    next(err)
  }
}

export async function resetPassword(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.resetPasswordWithOtp(req.body)
    sendSuccess(res, result, 'Password reset successfully. Please sign in.')
  } catch (err) {
    next(err)
  }
}
