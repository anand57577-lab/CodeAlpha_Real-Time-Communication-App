import type { NextFunction, Request, Response } from 'express'
import { Prisma } from '@prisma/client'
import multer from 'multer'
import { ZodError } from 'zod'
import { env } from '../config/env'
import { AppError } from '../utils/appError'

export function notFoundHandler(req: Request, _res: Response, next: NextFunction) {
  next(AppError.notFound(`Route not found: ${req.method} ${req.originalUrl}`))
}

function redactSensitiveValues(message: string) {
  return message
    .replace(/\b(?:postgres|postgresql):\/\/[^\s'"]+/gi, '[redacted database URL]')
    .replace(
      /\b(password|secret|token|authorization)(\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;]+)/gi,
      '$1$2[redacted]'
    )
}

function logInternalError(err: unknown, req: Request) {
  const details = {
    method: req.method,
    path: req.path,
    name: err instanceof Error ? err.name : 'UnknownError',
    ...(err instanceof Error ? { message: redactSensitiveValues(err.message) } : {}),
    ...(err instanceof Prisma.PrismaClientKnownRequestError
      ? {
          code: err.code,
          ...(typeof err.meta?.modelName === 'string' ? { model: err.meta.modelName } : {}),
        }
      : {}),
  }
  console.error('[UnhandledError]', details)
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
      code: err.code,
      ...(err.details ? { details: err.details } : {}),
    })
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: err.flatten().fieldErrors,
    })
  }

  if (err instanceof multer.MulterError) {
    return res.status(400).json({
      success: false,
      message: err.code === 'LIMIT_FILE_SIZE' ? `File exceeds maximum allowed size (${env.MAX_FILE_SIZE_MB}MB)` : err.message,
      code: 'UPLOAD_ERROR',
    })
  }

  const isDatabaseUnavailable =
    (err instanceof Prisma.PrismaClientKnownRequestError &&
      ['P1001', 'P1002', 'P1008', 'P1017'].includes(err.code)) ||
    (err instanceof Error &&
      err.name.startsWith('PrismaClient') &&
      /connection.*(?:closed|kind:\s*closed|timed out|reset)|kind:\s*closed/i.test(err.message))

  if (isDatabaseUnavailable) {
    logInternalError(err, req)
    return res.status(503).json({
      success: false,
      message: 'The database is temporarily unavailable. Please try again.',
      code: 'DATABASE_UNAVAILABLE',
    })
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      return res.status(409).json({
        success: false,
        message: 'A record with this unique value already exists',
        code: 'CONFLICT',
      })
    }
    if (err.code === 'P2025') {
      logInternalError(err, req)
      return res.status(404).json({
        success: false,
        message: 'Requested record was not found',
        code: 'NOT_FOUND',
      })
    }
  }

  logInternalError(err, req)

  return res.status(500).json({
    success: false,
    message: 'An unexpected error occurred',
    code: 'INTERNAL_ERROR',
  })
}
