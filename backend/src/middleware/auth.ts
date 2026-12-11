import type { NextFunction, Response } from 'express'
import { prisma } from '../config/db'
import type { AuthRequest } from '../types'
import { AppError } from '../utils/appError'
import { verifyAccessToken } from '../utils/jwt'

export async function requireAuth(req: AuthRequest, _res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization
    if (!authHeader?.startsWith('Bearer ')) {
      throw AppError.unauthorized('Missing authorization token')
    }

    const token = authHeader.slice(7).trim()
    if (!token) {
      throw AppError.unauthorized('Missing authorization token')
    }

    let payload
    try {
      payload = verifyAccessToken(token)
    } catch {
      throw AppError.unauthorized('Invalid or expired access token', 'TOKEN_EXPIRED')
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, name: true, isVerified: true },
    })

    if (!user) {
      throw AppError.unauthorized('User account no longer exists')
    }

    if (!user.isVerified) {
      throw AppError.forbidden('Please verify your email address before continuing', 'EMAIL_NOT_VERIFIED')
    }

    req.user = user
    next()
  } catch (err) {
    next(err)
  }
}
