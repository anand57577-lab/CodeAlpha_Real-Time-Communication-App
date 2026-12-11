import crypto from 'crypto'
import { prisma } from '../../config/db'
import { env } from '../../config/env'
import { sendMail } from '../../config/mailer'
import { getIceServers } from '../../config/webrtc'
import { AppError } from '../../utils/appError'

function meetingCode() {
  return `room-${crypto.randomBytes(4).toString('hex').slice(0, 6)}`
}

async function findMeeting(meetingId: string) {
  const meeting = await prisma.meeting.findFirst({
    where: { OR: [{ id: meetingId }, { meetingCode: meetingId }] },
  })
  if (!meeting) throw AppError.notFound('Meeting does not exist')
  return meeting
}

async function requireHost(meetingId: string, userId: string) {
  const meeting = await findMeeting(meetingId)
  if (meeting.hostId !== userId) throw AppError.forbidden('Host permission required')
  return meeting
}

async function requireParticipant(meetingId: string, userId: string) {
  const meeting = await findMeeting(meetingId)
  const participant = await prisma.meetingParticipant.findUnique({
    where: { meetingId_userId: { meetingId: meeting.id, userId } },
  })
  if (!participant || participant.leftAt || participant.isBanned) {
    throw AppError.forbidden('You are not an active participant in this meeting')
  }
  return { meeting, participant }
}

async function fullMeeting(meetingId: string, userId: string) {
  const meeting = await findMeeting(meetingId)
  const participant = await prisma.meetingParticipant.findUnique({
    where: { meetingId_userId: { meetingId: meeting.id, userId } },
  })
  if (meeting.hostId !== userId && (!participant || participant.leftAt || participant.isBanned)) {
    throw AppError.forbidden('You do not have access to this meeting')
  }
  return prisma.meeting.findUnique({
    where: { id: meeting.id },
    include: {
      host: { select: { id: true, name: true, email: true, profile: { select: { avatarUrl: true } } } },
      settings: true,
      permissions: true,
      participants: {
        where: { leftAt: null, isBanned: false },
        include: { user: { select: { id: true, name: true, email: true, profile: { select: { avatarUrl: true } } } } },
      },
    },
  })
}

export async function createMeeting(userId: string, body: any) {
  let code = meetingCode()
  while (await prisma.meeting.findUnique({ where: { meetingCode: code } })) code = meetingCode()
  const shareUrl = `${env.MEETING_BASE_URL.replace(/\/$/, '')}/${code}`
  const meeting = await prisma.meeting.create({
    data: {
      meetingCode: code,
      title: body.title,
      hostId: userId,
      shareUrl,
      scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : null,
      status: 'CREATED',
      settings: {
        create: {
          waitingRoomEnabled: true,
          allowGuestJoin: true,
          maxParticipants: body.maxParticipants ?? env.DEFAULT_MEETING_MAX_PARTICIPANTS,
        },
      },
      permissions: {
        create: {
          allowScreenShare: body.allowParticipantScreenShare ?? true,
          allowWhiteboard: body.allowParticipantWhiteboard ?? true,
          allowChat: body.allowChat ?? true,
        },
      },
      participants: {
        create: {
          userId,
          role: 'HOST',
          isAudioOn: true,
          isVideoOn: true,
        },
      },
    },
    include: { settings: true, permissions: true },
  })
  return { ...meeting, iceServers: getIceServers() }
}

export async function getMeeting(meetingId: string, userId: string) {
  const meeting = await fullMeeting(meetingId, userId)
  return meeting ? { ...meeting, iceServers: getIceServers() } : null
}

export async function history(userId: string) {
  return prisma.meeting.findMany({
    where: {
      OR: [{ hostId: userId }, { participants: { some: { userId } } }],
    },
    include: {
      host: { select: { id: true, name: true, email: true } },
      participants: { include: { user: { select: { id: true, name: true } } } },
    },
    orderBy: { createdAt: 'desc' },
  })
}

export async function joinMeeting(meetingId: string, userId: string) {
  const meeting = await findMeeting(meetingId)
  if (meeting.status === 'ENDED') throw AppError.conflict('This meeting has ended')
  if (meeting.isLocked && meeting.hostId !== userId) throw AppError.forbidden('This meeting is locked')

  const existing = await prisma.meetingParticipant.findUnique({
    where: { meetingId_userId: { meetingId: meeting.id, userId } },
  })
  if (existing?.isBanned) throw AppError.forbidden('You have been removed from this meeting')
  if (meeting.hostId === userId) {
    return {
      admitted: true,
      waitingRoom: false,
      hostCanStart: meeting.status === 'CREATED',
      meeting: await fullMeeting(meeting.id, userId),
      iceServers: getIceServers(),
    }
  }

  if (meeting.status !== 'ACTIVE') {
    await prisma.meetingWaitingRoom.upsert({
      where: { meetingId_userId: { meetingId: meeting.id, userId } },
      create: { meetingId: meeting.id, userId, status: 'WAITING' },
      update: { status: 'WAITING', decidedAt: null, decidedById: null, requestedAt: new Date() },
    })
    return {
      admitted: false,
      waitingRoom: true,
      status: meeting.status,
      meeting: { id: meeting.id, meetingCode: meeting.meetingCode, title: meeting.title, status: meeting.status, hostId: meeting.hostId },
    }
  }

  const entry = await prisma.meetingWaitingRoom.findUnique({
    where: { meetingId_userId: { meetingId: meeting.id, userId } },
  })
  if (entry?.status !== 'ADMITTED') {
    await prisma.meetingWaitingRoom.upsert({
      where: { meetingId_userId: { meetingId: meeting.id, userId } },
      create: { meetingId: meeting.id, userId, status: 'WAITING' },
      update: entry?.status === 'REJECTED'
        ? { status: 'WAITING', decidedAt: null, decidedById: null, requestedAt: new Date() }
        : {},
    })
    return {
      admitted: false,
      waitingRoom: true,
      status: meeting.status,
      meeting: { id: meeting.id, meetingCode: meeting.meetingCode, title: meeting.title, status: meeting.status, hostId: meeting.hostId },
    }
  }

  const settings = await prisma.meetingSettings.findUnique({ where: { meetingId: meeting.id } })
  const activeCount = await prisma.meetingParticipant.count({
    where: { meetingId: meeting.id, leftAt: null, isBanned: false },
  })
  if (activeCount >= (settings?.maxParticipants ?? env.DEFAULT_MEETING_MAX_PARTICIPANTS)) {
    throw AppError.conflict('This meeting has reached its participant limit')
  }
  await prisma.meetingParticipant.upsert({
    where: { meetingId_userId: { meetingId: meeting.id, userId } },
    create: {
      meetingId: meeting.id,
      userId,
      role: 'PARTICIPANT',
      isAudioOn: !(settings?.muteOnEntry ?? false),
      isVideoOn: !(settings?.videoOffOnEntry ?? false),
    },
    update: { leftAt: null, joinedAt: new Date(), role: 'PARTICIPANT' },
  })
  return { admitted: true, waitingRoom: false, meeting: await fullMeeting(meeting.id, userId), iceServers: getIceServers() }
}

export async function leaveMeeting(meetingId: string, userId: string) {
  const { meeting, participant } = await requireParticipant(meetingId, userId)
  await prisma.meetingParticipant.update({
    where: { id: participant.id },
    data: { leftAt: new Date(), isScreenSharing: false },
  })
  return { left: true, meetingId: meeting.meetingCode }
}

export async function startMeeting(meetingId: string, userId: string) {
  const meeting = await requireHost(meetingId, userId)
  if (meeting.status === 'ENDED') throw AppError.conflict('Ended meetings cannot be restarted')
  return prisma.meeting.update({
    where: { id: meeting.id },
    data: { status: 'ACTIVE', startedAt: new Date(), endedAt: null },
  })
}

export async function endMeeting(meetingId: string, userId: string) {
  const meeting = await requireHost(meetingId, userId)
  return prisma.meeting.update({
    where: { id: meeting.id },
    data: { status: 'ENDED', endedAt: new Date() },
  })
}

export async function getParticipants(meetingId: string, userId: string) {
  await requireParticipant(meetingId, userId)
  const meeting = await findMeeting(meetingId)
  return prisma.meetingParticipant.findMany({
    where: { meetingId: meeting.id, leftAt: null, isBanned: false },
    include: { user: { select: { id: true, name: true, email: true, profile: { select: { avatarUrl: true } } } } },
  })
}

export async function getMessages(meetingId: string, userId: string) {
  await requireParticipant(meetingId, userId)
  const meeting = await findMeeting(meetingId)
  return prisma.meetingChatMessage.findMany({
    where: { meetingId: meeting.id },
    include: { sender: { select: { id: true, name: true, profile: { select: { avatarUrl: true } } } } },
    orderBy: { createdAt: 'asc' },
  })
}

export async function updateSettings(meetingId: string, userId: string, body: any) {
  const meeting = await requireHost(meetingId, userId)
  await prisma.meetingSettings.upsert({
    where: { meetingId: meeting.id },
    create: {
      meetingId: meeting.id,
      waitingRoomEnabled: !!body.waitingRoomEnabled,
      maxParticipants: body.maxParticipants ?? env.DEFAULT_MEETING_MAX_PARTICIPANTS,
    },
    update: {
      ...(typeof body.waitingRoomEnabled === 'boolean' ? { waitingRoomEnabled: body.waitingRoomEnabled } : {}),
      ...(typeof body.maxParticipants === 'number' ? { maxParticipants: body.maxParticipants } : {}),
    },
  })
  await prisma.meetingPermission.upsert({
    where: { meetingId: meeting.id },
    create: { meetingId: meeting.id },
    update: {
      ...(typeof body.allowParticipantScreenShare === 'boolean' ? { allowScreenShare: body.allowParticipantScreenShare } : {}),
      ...(typeof body.allowParticipantWhiteboard === 'boolean' ? { allowWhiteboard: body.allowParticipantWhiteboard } : {}),
      ...(typeof body.allowChat === 'boolean' ? { allowChat: body.allowChat } : {}),
    },
  })
  if (typeof body.isLocked === 'boolean') {
    await prisma.meeting.update({ where: { id: meeting.id }, data: { isLocked: body.isLocked } })
  }
  return fullMeeting(meeting.id, userId)
}

export async function admitParticipant(meetingId: string, userId: string, participantId: string) {
  const hostMeeting = await requireHost(meetingId, userId)
  if (hostMeeting.status !== 'ACTIVE') throw AppError.conflict('Start the meeting before admitting participants')
  const meeting = await findMeeting(meetingId)
  const entry = await prisma.meetingWaitingRoom.findUnique({
    where: { meetingId_userId: { meetingId: meeting.id, userId: participantId } },
  })
  if (!entry || entry.status !== 'WAITING') throw AppError.notFound('Waiting participant not found')
  await prisma.meetingWaitingRoom.update({ where: { id: entry.id }, data: { status: 'ADMITTED', decidedAt: new Date(), decidedById: userId } })
  return { admitted: true, participantId }
}

export async function getWaitingRoom(meetingId: string, userId: string) {
  const meeting = await requireHost(meetingId, userId)
  return prisma.meetingWaitingRoom.findMany({
    where: { meetingId: meeting.id, status: 'WAITING' },
    include: { user: { select: { id: true, name: true, email: true, profile: { select: { avatarUrl: true } } } } },
    orderBy: { requestedAt: 'asc' },
  })
}

export async function admitAll(meetingId: string, userId: string) {
  const hostMeeting = await requireHost(meetingId, userId)
  if (hostMeeting.status !== 'ACTIVE') throw AppError.conflict('Start the meeting before admitting participants')
  const waiting = await prisma.meetingWaitingRoom.findMany({
    where: { meetingId: hostMeeting.id, status: 'WAITING' },
    select: { userId: true },
  })
  await prisma.meetingWaitingRoom.updateMany({
    where: { meetingId: hostMeeting.id, status: 'WAITING' },
    data: { status: 'ADMITTED', decidedAt: new Date(), decidedById: userId },
  })
  return { admitted: waiting.map((entry) => entry.userId) }
}

export async function removeParticipant(meetingId: string, userId: string, participantId: string) {
  await requireHost(meetingId, userId)
  const meeting = await findMeeting(meetingId)
  if (participantId === meeting.hostId) throw AppError.badRequest('The host cannot be removed')
  await prisma.meetingParticipant.updateMany({
    where: { meetingId: meeting.id, userId: participantId },
    data: { isBanned: true, leftAt: new Date() },
  })
  return { removed: true, participantId }
}

export async function muteParticipant(meetingId: string, userId: string, participantId: string) {
  await requireHost(meetingId, userId)
  const meeting = await findMeeting(meetingId)
  await prisma.meetingParticipant.updateMany({
    where: { meetingId: meeting.id, userId: participantId },
    data: { isMutedByHost: true, isAudioOn: false, canPublishAudio: false },
  })
  return { muted: true, participantId }
}

export async function muteAll(meetingId: string, userId: string) {
  const meeting = await requireHost(meetingId, userId)
  await prisma.meetingParticipant.updateMany({
    where: { meetingId: meeting.id, leftAt: null, role: { not: 'HOST' } },
    data: { isMutedByHost: true, isAudioOn: false, canPublishAudio: false },
  })
  return { mutedAll: true }
}

export async function sendInvitationEmail(meetingId: string, userId: string, email: string) {
  const meeting = await requireHost(meetingId, userId)
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw AppError.badRequest('A valid email address is required')
  const host = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } })
  await sendMail({
    to: email,
    subject: `Invitation to ${meeting.title}`,
    text: `${host?.name ?? 'A host'} invited you to ${meeting.title}. Meeting ID: ${meeting.meetingCode}. Join: ${meeting.shareUrl}`,
    html: `<p><strong>${host?.name ?? 'A host'}</strong> invited you to <strong>${meeting.title}</strong>.</p><p>Meeting ID: ${meeting.meetingCode}</p><p><a href="${meeting.shareUrl}">Join meeting</a></p>`,
  })
  await prisma.meetingInvitation.create({
    data: { meetingId: meeting.id, inviterId: userId, inviteeEmail: email },
  })
  return { sent: true, email }
}
