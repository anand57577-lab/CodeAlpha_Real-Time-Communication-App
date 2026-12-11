import { Router } from 'express'
import { requireAuth } from '../../middleware/auth'
import { validate } from '../../middleware/validate'
import { z } from 'zod'
import { env } from '../../config/env'
import * as controller from './meetings.controller'

export const meetingsRouter = Router()

meetingsRouter.use(requireAuth)

const createSchema = z.object({
  title: z.string().trim().min(1).max(120),
  scheduledAt: z.string().datetime().optional(),
  waitingRoomEnabled: z.boolean().optional(),
  allowParticipantScreenShare: z.boolean().optional(),
  allowParticipantWhiteboard: z.boolean().optional(),
  allowChat: z.boolean().optional(),
  maxParticipants: z.number().int().min(2).max(env.MAX_MEETING_PARTICIPANTS).optional(),
})

meetingsRouter.post('/', validate({ body: createSchema }), controller.createMeeting)
meetingsRouter.get('/history', controller.history)
meetingsRouter.get('/:meetingId', controller.getMeeting)
meetingsRouter.post('/:meetingId/join', controller.joinMeeting)
meetingsRouter.post('/:meetingId/leave', controller.leaveMeeting)
meetingsRouter.post('/:meetingId/start', controller.startMeeting)
meetingsRouter.post('/:meetingId/end', controller.endMeeting)
meetingsRouter.get('/:meetingId/participants', controller.getParticipants)
meetingsRouter.get('/:meetingId/messages', controller.getMessages)
meetingsRouter.patch('/:meetingId/settings', controller.updateSettings)
meetingsRouter.post('/:meetingId/participants/:participantId/admit', controller.admitParticipant)
meetingsRouter.get('/:meetingId/waiting-room', controller.getWaitingRoom)
meetingsRouter.post('/:meetingId/waiting-room/admit-all', controller.admitAll)
meetingsRouter.post('/:meetingId/participants/:participantId/remove', controller.removeParticipant)
meetingsRouter.post('/:meetingId/participants/:participantId/mute', controller.muteParticipant)
meetingsRouter.post('/:meetingId/mute-all', controller.muteAll)
meetingsRouter.post('/:meetingId/invitations/email', controller.sendInvitationEmail)
