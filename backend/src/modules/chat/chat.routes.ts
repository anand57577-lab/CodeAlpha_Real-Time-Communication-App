import { Router } from 'express'
import { requireAuth } from '../../middleware/auth'
import { validate } from '../../middleware/validate'
import * as chatController from './chat.controller'
import {
  addMemberSchema,
  createConversationSchema,
  editMessageSchema,
  sendMessageSchema,
} from './chat.validator'

export const chatRouter = Router()

chatRouter.use(requireAuth)

chatRouter.get('/', chatController.listConversations)
chatRouter.post('/', validate({ body: createConversationSchema }), chatController.createConversation)
chatRouter.get('/:id', chatController.getConversation)
chatRouter.post('/:id/members', validate({ body: addMemberSchema }), chatController.addMember)
chatRouter.delete('/:id/members/:memberId', chatController.removeMember)
chatRouter.get('/:id/messages', chatController.listMessages)
chatRouter.post('/:id/messages', validate({ body: sendMessageSchema }), chatController.sendMessage)
chatRouter.patch(
  '/:id/messages/:messageId',
  validate({ body: editMessageSchema }),
  chatController.editMessage
)
chatRouter.delete('/:id/messages/:messageId', chatController.deleteMessage)
chatRouter.post('/:id/read', chatController.markRead)
