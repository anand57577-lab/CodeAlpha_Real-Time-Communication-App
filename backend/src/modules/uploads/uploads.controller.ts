import type { NextFunction, Request, Response } from 'express'
import fs from 'fs'
import { getRouteParam, type AuthRequest } from '../../types'
import { sendCreated, sendSuccess } from '../../utils/apiResponse'
import { AppError } from '../../utils/appError'
import * as uploadsService from './uploads.service'

export async function uploadFile(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.file) {
      throw AppError.badRequest('File is required')
    }
    const record = await uploadsService.storeUploadedFile({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      sizeBytes: req.file.size,
      uploaderId: req.user!.id,
      isPublic: false,
      folder: 'meetly/files',
    })
    sendCreated(res, uploadsService.formatFileRecord(record, req.user!.id), 'File uploaded successfully.')
  } catch (err) {
    next(err)
  }
}

export async function listFiles(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined
    const files = await uploadsService.listAccessibleFiles(req.user!.id, search)
    sendSuccess(res, files)
  } catch (err) {
    next(err)
  }
}

export async function getFileMeta(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const file = await uploadsService.getAuthorizedFile(getRouteParam(req, 'fileId'), req.user!.id)
    sendSuccess(res, uploadsService.formatFileRecord(file, req.user!.id))
  } catch (err) {
    next(err)
  }
}

export async function downloadFile(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const file = await uploadsService.getAuthorizedFile(getRouteParam(req, 'fileId'), req.user!.id)
    const localPath = uploadsService.resolveLocalFilePath(file.storageKey)

    if (!localPath) {
      res.redirect(file.url)
      return
    }

    if (!fs.existsSync(localPath)) {
      throw AppError.notFound('Stored file data is missing')
    }

    const safeName = file.originalName.replace(/["\r\n]/g, '_')
    res.setHeader('Content-Type', file.mimeType)
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`)
    fs.createReadStream(localPath).pipe(res)
  } catch (err) {
    next(err)
  }
}

export async function servePublicFile(req: Request, res: Response, next: NextFunction) {
  try {
    const file = await uploadsService.getAuthorizedFile(getRouteParam(req, 'fileId'))
    if (!file.isPublic) {
      throw AppError.forbidden('File is not public')
    }
    const localPath = uploadsService.resolveLocalFilePath(file.storageKey)
    if (!localPath) {
      res.redirect(file.url)
      return
    }
    if (!fs.existsSync(localPath)) {
      throw AppError.notFound('Stored file data is missing')
    }
    res.setHeader('Content-Type', file.mimeType)
    res.setHeader('Cache-Control', 'public, max-age=86400')
    fs.createReadStream(localPath).pipe(res)
  } catch (err) {
    next(err)
  }
}
