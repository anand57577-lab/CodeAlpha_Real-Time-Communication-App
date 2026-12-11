import { Router } from 'express'
import { requireAuth } from '../../middleware/auth'
import { uploadMiddleware } from '../../middleware/upload'
import { validate } from '../../middleware/validate'
import * as usersController from './users.controller'
import { updateProfileSchema } from './users.validator'

export const usersRouter = Router()

usersRouter.use(requireAuth)

usersRouter.get('/me', usersController.getMe)
usersRouter.patch('/me', validate({ body: updateProfileSchema }), usersController.updateMe)
usersRouter.post('/me/avatar', uploadMiddleware.single('avatar'), usersController.uploadAvatar)
usersRouter.get('/me/dashboard', usersController.getDashboard)
usersRouter.get('/', usersController.listUsers)
usersRouter.get('/:id', usersController.getUser)
