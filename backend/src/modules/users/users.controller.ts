import type { NextFunction, Response } from 'express'
import { getRouteParam, type AuthRequest } from '../../types'
import { sendSuccess } from '../../utils/apiResponse'
import { AppError } from '../../utils/appError'
import * as uploadsService from '../uploads/uploads.service'
import * as usersService from './users.service'

export async function getMe(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const user = await usersService.getCurrentUser(req.user!.id)
    sendSuccess(res, user)
  } catch (err) {
    next(err)
  }
}

export async function updateMe(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const user = await usersService.updateCurrentUser(req.user!.id, req.body)
    sendSuccess(res, user, 'Profile updated successfully.')
  } catch (err) {
    next(err)
  }
}

export async function uploadAvatar(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.file) {
      throw AppError.badRequest('Avatar image file is required')
    }
    if (!req.file.mimetype.startsWith('image/')) {
      throw AppError.badRequest('Avatar must be an image file')
    }
    const stored = await uploadsService.storeUploadedFile({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      sizeBytes: req.file.size,
      uploaderId: req.user!.id,
      isPublic: true,
      folder: 'meetly/avatars',
    })

    const publicId = stored.storageKey.startsWith('cloudinary:')
      ? stored.storageKey.slice('cloudinary:'.length)
      : undefined
    const user = await usersService.updateUserAvatar(req.user!.id, stored.url, publicId)
    sendSuccess(res, user, 'Profile photo updated.')
  } catch (err) {
    next(err)
  }
}

export async function getDashboard(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const dashboard = await usersService.getDashboardData(req.user!.id)
    sendSuccess(res, dashboard)
  } catch (err) {
    next(err)
  }
}

export async function listUsers(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined
    const users = await usersService.listContacts(req.user!.id, search)
    sendSuccess(res, users)
  } catch (err) {
    next(err)
  }
}

export async function getUser(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const user = await usersService.getUserById(getRouteParam(req, 'id'))
    sendSuccess(res, user)
  } catch (err) {
    next(err)
  }
}
