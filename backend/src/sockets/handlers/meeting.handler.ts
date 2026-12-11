import type { Server } from 'socket.io'
import type { InputJsonValue } from '@prisma/client/runtime/library'
import { prisma } from '../../config/db'
import { SOCKET_EVENTS } from '../events'
import type { AuthenticatedSocket } from '../index'

async function resolveMeeting(meetingId: string, userId: string) {
  const meeting = await prisma.meeting.findFirst({
    where: { OR: [{ id: meetingId }, { meetingCode: meetingId }] },
    include: { settings: true, permissions: true },
  })
  if (!meeting) return null
  const participant = await prisma.meetingParticipant.findUnique({
    where: { meetingId_userId: { meetingId: meeting.id, userId } },
  })
  if (meeting.hostId !== userId && (!participant || participant.leftAt || participant.isBanned)) return null
  return { meeting, participant }
}

export async function registerMeetingHandlers(io: Server, socket: AuthenticatedSocket) {
  const userId = socket.data.userId

  socket.on(SOCKET_EVENTS.MEETING_JOIN, async (payload: { meetingId?: string }, ack?: (value: unknown) => void) => {
    const meetingId = payload?.meetingId
    if (!meetingId) return ack?.({ ok: false, message: 'meetingId is required' })
    const resolved = await resolveMeeting(meetingId, userId)
    if (!resolved) return ack?.({ ok: false, message: 'Meeting access denied' })
    const { meeting } = resolved
    if (meeting.status === 'ENDED') return ack?.({ ok: false, message: 'Meeting has ended' })
    socket.join(`meeting:${meeting.id}`)
    socket.data.meetingRooms?.add(meeting.id)
    await prisma.meetingParticipant.upsert({
      where: { meetingId_userId: { meetingId: meeting.id, userId } },
      create: { meetingId: meeting.id, userId, role: meeting.hostId === userId ? 'HOST' : 'PARTICIPANT' },
      update: { leftAt: null, joinedAt: new Date() },
    })
    const participants = await prisma.meetingParticipant.findMany({
      where: { meetingId: meeting.id, leftAt: null, isBanned: false },
      include: { user: { select: { id: true, name: true, profile: { select: { avatarUrl: true } } } } },
      orderBy: { joinedAt: 'asc' },
    })
    socket.to(`meeting:${meeting.id}`).emit(SOCKET_EVENTS.MEETING_PARTICIPANT_JOINED, {
      meetingId: meeting.id,
      participant: participants.find((item) => item.userId === userId),
    })
    ack?.({ ok: true, meetingId: meeting.id, participants, hostId: meeting.hostId })
  })

  socket.on(SOCKET_EVENTS.MEETING_LEAVE, async (payload: { meetingId?: string }) => {
    const meetingId = payload?.meetingId
    if (!meetingId) return
    const resolved = await resolveMeeting(meetingId, userId)
    if (!resolved) return
    const { meeting } = resolved
    await prisma.meetingParticipant.updateMany({
      where: { meetingId: meeting.id, userId },
      data: { leftAt: new Date(), isScreenSharing: false },
    })
    socket.leave(`meeting:${meeting.id}`)
    socket.data.meetingRooms?.delete(meeting.id)
    socket.to(`meeting:${meeting.id}`).emit(SOCKET_EVENTS.MEETING_PARTICIPANT_LEFT, { meetingId: meeting.id, userId })
  })

  const relayRtc = (eventName: string) => {
    socket.on(eventName, async (payload: { meetingId?: string; targetUserId?: string; data?: unknown; candidate?: unknown; sdp?: unknown }) => {
      if (!payload?.meetingId || !payload.targetUserId) return
      const resolved = await resolveMeeting(payload.meetingId, userId)
      if (!resolved) return
      io.to(`user:${payload.targetUserId}`).emit(eventName, {
        meetingId: resolved.meeting.id,
        fromUserId: userId,
        data: payload.data,
        candidate: payload.candidate,
        sdp: payload.sdp,
      })
    })
  }
  relayRtc(SOCKET_EVENTS.RTC_OFFER)
  relayRtc(SOCKET_EVENTS.RTC_ANSWER)
  relayRtc(SOCKET_EVENTS.RTC_ICE_CANDIDATE)

  socket.on(SOCKET_EVENTS.PARTICIPANT_MEDIA_STATE, async (payload: { meetingId?: string; isAudioOn?: boolean; isVideoOn?: boolean }) => {
    if (!payload?.meetingId) return
    const resolved = await resolveMeeting(payload.meetingId, userId)
    if (!resolved) return
    await prisma.meetingParticipant.updateMany({
      where: { meetingId: resolved.meeting.id, userId },
      data: {
        ...(typeof payload.isAudioOn === 'boolean' ? { isAudioOn: payload.isAudioOn } : {}),
        ...(typeof payload.isVideoOn === 'boolean' ? { isVideoOn: payload.isVideoOn } : {}),
      },
    })
    socket.to(`meeting:${resolved.meeting.id}`).emit(SOCKET_EVENTS.PARTICIPANT_MEDIA_STATE, {
      meetingId: resolved.meeting.id,
      userId,
      isAudioOn: payload.isAudioOn,
      isVideoOn: payload.isVideoOn,
    })
  })

  socket.on(SOCKET_EVENTS.MEETING_CHAT_SEND, async (payload: { meetingId?: string; content?: string }, ack?: (value: unknown) => void) => {
    const content = payload?.content?.trim()
    if (!payload?.meetingId || !content || content.length > 4000) return ack?.({ ok: false, message: 'Valid meetingId and message content are required' })
    const resolved = await resolveMeeting(payload.meetingId, userId)
    if (!resolved) return ack?.({ ok: false, message: 'Meeting access denied' })
    const { meeting, participant } = resolved
    if (meeting.status !== 'ACTIVE') return ack?.({ ok: false, message: 'Meeting is not active' })
    if (!meeting.permissions?.allowChat || (!participant?.canChat && meeting.hostId !== userId)) return ack?.({ ok: false, message: 'Chat is disabled' })
    const message = await prisma.meetingChatMessage.create({
      data: { meetingId: meeting.id, senderId: userId, content },
      include: { sender: { select: { id: true, name: true, profile: { select: { avatarUrl: true } } } } },
    })
    io.to(`meeting:${meeting.id}`).emit(SOCKET_EVENTS.MEETING_CHAT_NEW, message)
    ack?.({ ok: true, data: message })
  })

  socket.on(SOCKET_EVENTS.WHITEBOARD_DRAW, async (payload: { meetingId?: string; payload?: Record<string, unknown>; type?: 'DRAW' | 'ERASE' | 'LINE' | 'SHAPE' | 'TEXT' }) => {
    if (!payload?.meetingId || !payload.payload) return
    const resolved = await resolveMeeting(payload.meetingId, userId)
    if (!resolved) return
    const { meeting, participant } = resolved
    if (!meeting.permissions?.allowWhiteboard || (!participant?.canWhiteboard && meeting.hostId !== userId)) return
    const session = await prisma.whiteboardSession.upsert({
      where: { meetingId: meeting.id },
      create: { meetingId: meeting.id, ownerId: meeting.hostId, title: 'Meeting whiteboard' },
      update: {},
    })
    const seq = await prisma.whiteboardOperation.count({ where: { sessionId: session.id } })
    const operation = await prisma.whiteboardOperation.create({
      data: { sessionId: session.id, userId, seq: seq + 1, type: payload.type ?? 'DRAW', payload: payload.payload as unknown as InputJsonValue },
    })
    socket.to(`meeting:${meeting.id}`).emit(SOCKET_EVENTS.WHITEBOARD_DRAW, operation)
  })

  socket.on(SOCKET_EVENTS.WHITEBOARD_CLEAR, async (payload: { meetingId?: string }) => {
    if (!payload?.meetingId) return
    const resolved = await resolveMeeting(payload.meetingId, userId)
    if (!resolved || resolved.meeting.hostId !== userId) return
    const session = await prisma.whiteboardSession.findUnique({ where: { meetingId: resolved.meeting.id } })
    if (!session) return
    await prisma.whiteboardOperation.deleteMany({ where: { sessionId: session.id } })
    io.to(`meeting:${resolved.meeting.id}`).emit(SOCKET_EVENTS.WHITEBOARD_CLEAR, { meetingId: resolved.meeting.id })
  })

  socket.on(SOCKET_EVENTS.SCREEN_START, async (payload: { meetingId?: string }) => {
    if (!payload?.meetingId) return
    const resolved = await resolveMeeting(payload.meetingId, userId)
    if (!resolved) return
    const { meeting, participant } = resolved
    if (!meeting.permissions?.allowScreenShare || (!participant?.canScreenShare && meeting.hostId !== userId)) return
    await prisma.meetingParticipant.updateMany({ where: { meetingId: meeting.id, userId }, data: { isScreenSharing: true } })
    io.to(`meeting:${meeting.id}`).emit(SOCKET_EVENTS.SCREEN_START, { meetingId: meeting.id, userId })
  })

  socket.on(SOCKET_EVENTS.SCREEN_STOP, async (payload: { meetingId?: string }) => {
    if (!payload?.meetingId) return
    const resolved = await resolveMeeting(payload.meetingId, userId)
    if (!resolved) return
    await prisma.meetingParticipant.updateMany({ where: { meetingId: resolved.meeting.id, userId }, data: { isScreenSharing: false } })
    io.to(`meeting:${resolved.meeting.id}`).emit(SOCKET_EVENTS.SCREEN_STOP, { meetingId: resolved.meeting.id, userId })
  })

  socket.on(SOCKET_EVENTS.MEETING_PARTICIPANT_REMOVE, async (payload: { meetingId?: string; participantId?: string }) => {
    if (!payload?.meetingId || !payload.participantId) return
    const resolved = await resolveMeeting(payload.meetingId, userId)
    if (!resolved || resolved.meeting.hostId !== userId || payload.participantId === userId) return
    await prisma.meetingParticipant.updateMany({
      where: { meetingId: resolved.meeting.id, userId: payload.participantId },
      data: { isBanned: true, leftAt: new Date() },
    })
    io.to(`meeting:${resolved.meeting.id}`).emit(SOCKET_EVENTS.MEETING_PARTICIPANT_REMOVE, { meetingId: resolved.meeting.id, participantId: payload.participantId })
  })

  socket.on(SOCKET_EVENTS.MEETING_PARTICIPANT_MUTE, async (payload: { meetingId?: string; participantId?: string }) => {
    if (!payload?.meetingId || !payload.participantId) return
    const resolved = await resolveMeeting(payload.meetingId, userId)
    if (!resolved || resolved.meeting.hostId !== userId) return
    await prisma.meetingParticipant.updateMany({
      where: { meetingId: resolved.meeting.id, userId: payload.participantId },
      data: { isMutedByHost: true, isAudioOn: false, canPublishAudio: false },
    })
    io.to(`meeting:${resolved.meeting.id}`).emit(SOCKET_EVENTS.MEETING_PARTICIPANT_MUTE, { meetingId: resolved.meeting.id, participantId: payload.participantId })
  })

  socket.on(SOCKET_EVENTS.MEETING_ENDED, async (payload: { meetingId?: string }) => {
    if (!payload?.meetingId) return
    const resolved = await resolveMeeting(payload.meetingId, userId)
    if (!resolved || resolved.meeting.hostId !== userId) return
    await prisma.meeting.update({ where: { id: resolved.meeting.id }, data: { status: 'ENDED', endedAt: new Date() } })
    io.to(`meeting:${resolved.meeting.id}`).emit(SOCKET_EVENTS.MEETING_ENDED, { meetingId: resolved.meeting.id })
  })

  socket.on('disconnect', async () => {
    for (const meetingId of socket.data.meetingRooms ?? []) {
      await prisma.meetingParticipant.updateMany({
        where: { meetingId, userId },
        data: { leftAt: new Date(), isScreenSharing: false },
      })
      io.to(`meeting:${meetingId}`).emit(SOCKET_EVENTS.MEETING_PARTICIPANT_LEFT, { meetingId, userId })
    }
  })
}
