import { Router } from 'express'
import { requireAuth } from '../../middleware/auth'
import { uploadMiddleware } from '../../middleware/upload'
import * as uploadsController from './uploads.controller'

export const uploadsRouter = Router()

uploadsRouter.get('/:fileId/public', uploadsController.servePublicFile)

uploadsRouter.use(requireAuth)
uploadsRouter.get('/', uploadsController.listFiles)
uploadsRouter.post('/', uploadMiddleware.single('file'), uploadsController.uploadFile)
uploadsRouter.get('/:fileId', uploadsController.getFileMeta)
uploadsRouter.get('/:fileId/download', uploadsController.downloadFile)
