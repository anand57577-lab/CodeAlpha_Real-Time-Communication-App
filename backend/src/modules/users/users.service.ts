import { prisma } from '../../config/db'
import { AppError } from '../../utils/appError'

export function formatUserSummary(user: {
  id: string
  name: string
  email: string
  isVerified: boolean
  isOnline: boolean
  lastSeenAt: Date | null
  profile?: {
    avatarUrl: string | null
    jobTitle: string | null
    bio: string | null
    phone: string | null
    darkMeetingMode: boolean
    notifyMessages: boolean
    notifyMeetings: boolean
    notifyContacts: boolean
    preferredCameraId: string | null
    preferredMicId: string | null
  } | null
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    isVerified: user.isVerified,
    online: user.isOnline,
    lastSeenAt: user.lastSeenAt?.toISOString() ?? null,
    avatar: user.profile?.avatarUrl ?? undefined,
    jobTitle: user.profile?.jobTitle ?? undefined,
    bio: user.profile?.bio ?? undefined,
    phone: user.profile?.phone ?? undefined,
    preferences: user.profile
      ? {
          darkMeetingMode: user.profile.darkMeetingMode,
          notifyMessages: user.profile.notifyMessages,
          notifyMeetings: user.profile.notifyMeetings,
          notifyContacts: user.profile.notifyContacts,
          preferredCameraId: user.profile.preferredCameraId,
          preferredMicId: user.profile.preferredMicId,
        }
      : undefined,
  }
}

export async function getCurrentUser(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { profile: true },
  })
  if (!user) throw AppError.notFound('User not found')
  return formatUserSummary(user)
}

export async function updateCurrentUser(
  userId: string,
  input: {
    name?: string
    jobTitle?: string | null
    bio?: string | null
    phone?: string | null
    preferences?: {
      darkMeetingMode?: boolean
      notifyMessages?: boolean
      notifyMeetings?: boolean
      notifyContacts?: boolean
      preferredCameraId?: string | null
      preferredMicId?: string | null
    }
  }
) {
  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(input.name ? { name: input.name } : {}),
      profile: {
        upsert: {
          create: {
            jobTitle: input.jobTitle ?? null,
            bio: input.bio ?? null,
            phone: input.phone ?? null,
            darkMeetingMode: input.preferences?.darkMeetingMode ?? false,
            notifyMessages: input.preferences?.notifyMessages ?? true,
            notifyMeetings: input.preferences?.notifyMeetings ?? true,
            notifyContacts: input.preferences?.notifyContacts ?? true,
            preferredCameraId: input.preferences?.preferredCameraId ?? null,
            preferredMicId: input.preferences?.preferredMicId ?? null,
          },
          update: {
            ...(input.jobTitle !== undefined ? { jobTitle: input.jobTitle } : {}),
            ...(input.bio !== undefined ? { bio: input.bio } : {}),
            ...(input.phone !== undefined ? { phone: input.phone } : {}),
            ...(input.preferences?.darkMeetingMode !== undefined
              ? { darkMeetingMode: input.preferences.darkMeetingMode }
              : {}),
            ...(input.preferences?.notifyMessages !== undefined
              ? { notifyMessages: input.preferences.notifyMessages }
              : {}),
            ...(input.preferences?.notifyMeetings !== undefined
              ? { notifyMeetings: input.preferences.notifyMeetings }
              : {}),
            ...(input.preferences?.notifyContacts !== undefined
              ? { notifyContacts: input.preferences.notifyContacts }
              : {}),
            ...(input.preferences?.preferredCameraId !== undefined
              ? { preferredCameraId: input.preferences.preferredCameraId }
              : {}),
            ...(input.preferences?.preferredMicId !== undefined
              ? { preferredMicId: input.preferences.preferredMicId }
              : {}),
          },
        },
      },
    },
    include: { profile: true },
  })

  return formatUserSummary(updated)
}

export async function updateUserAvatar(userId: string, avatarUrl: string, avatarPublicId?: string) {
  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      profile: {
        upsert: {
          create: { avatarUrl, avatarPublicId: avatarPublicId ?? null },
          update: { avatarUrl, avatarPublicId: avatarPublicId ?? null },
        },
      },
    },
    include: { profile: true },
  })
  return formatUserSummary(updated)
}

export async function listContacts(currentUserId: string, search?: string) {
  const users = await prisma.user.findMany({
    where: {
      isVerified: true,
      id: { not: currentUserId },
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
              { profile: { jobTitle: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    },
    include: { profile: true },
    orderBy: [{ isOnline: 'desc' }, { name: 'asc' }],
    take: 100,
  })

  return users.map(formatUserSummary)
}

export async function getUserById(userId: string) {
  const user = await prisma.user.findFirst({
    where: { id: userId, isVerified: true },
    include: { profile: true },
  })
  if (!user) throw AppError.notFound('User not found')
  return formatUserSummary(user)
}

export async function getDashboardData(userId: string) {
  const [meetings, memberships, recentFiles] = await Promise.all([
    prisma.meeting.findMany({
      where: {
        OR: [
          { hostId: userId },
          { participants: { some: { userId } } },
          { invitations: { some: { inviteeId: userId } } },
        ],
      },
      include: {
        _count: { select: { participants: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 12,
    }),
    prisma.conversationMember.findMany({
      where: { userId },
      include: {
        conversation: {
          include: {
            members: {
              include: { user: { include: { profile: true } } },
            },
            messages: {
              where: { deletedAt: null },
              orderBy: { createdAt: 'desc' },
              take: 1,
              include: { sender: { select: { id: true, name: true } } },
            },
          },
        },
      },
      orderBy: { conversation: { lastMessageAt: 'desc' } },
      take: 10,
    }),
    prisma.uploadedFile.findMany({
      where: { uploaderId: userId },
      orderBy: { createdAt: 'desc' },
      take: 5,
    }),
  ])

  let totalUnread = 0
  const recentConversations = await Promise.all(
    memberships.map(async (m) => {
      const unreadCount = await prisma.message.count({
        where: {
          conversationId: m.conversationId,
          deletedAt: null,
          senderId: { not: userId },
          createdAt: { gt: m.lastReadAt },
        },
      })
      totalUnread += unreadCount
      const peer = m.conversation.members.find((cm) => cm.userId !== userId)?.user
      const lastMsg = m.conversation.messages[0]
      return {
        id: m.conversation.id,
        type: m.conversation.type,
        title:
          m.conversation.type === 'GROUP'
            ? m.conversation.title || 'Group chat'
            : peer?.name || 'Direct message',
        avatar: peer?.profile?.avatarUrl ?? undefined,
        online: m.conversation.type === 'DIRECT' ? Boolean(peer?.isOnline) : false,
        unreadCount,
        lastMessage: lastMsg
          ? {
              id: lastMsg.id,
              text: lastMsg.content,
              senderId: lastMsg.senderId,
              senderName: lastMsg.sender.name,
              createdAt: lastMsg.createdAt.toISOString(),
            }
          : null,
      }
    })
  )

  const upcomingMeetings = meetings
    .filter((m) => m.status !== 'ENDED')
    .slice(0, 5)
    .map((m) => ({
      id: m.id,
      meetingCode: m.meetingCode,
      title: m.title,
      status: m.status === 'ACTIVE' ? 'Live' : m.status === 'CREATED' ? 'Upcoming' : 'Completed',
      scheduledAt: m.scheduledAt?.toISOString() ?? m.createdAt.toISOString(),
      participants: m._count.participants,
      shareUrl: m.shareUrl,
    }))

  const recentMeetings = meetings.slice(0, 5).map((m) => ({
    id: m.id,
    meetingCode: m.meetingCode,
    title: m.title,
    status: m.status === 'ACTIVE' ? 'Live' : m.status === 'ENDED' ? 'Completed' : 'Upcoming',
    createdAt: m.createdAt.toISOString(),
    participants: m._count.participants,
    shareUrl: m.shareUrl,
  }))

  const recentActivity = [
    ...recentConversations
      .filter((c) => c.lastMessage)
      .slice(0, 3)
      .map((c) => ({
        id: `msg-${c.lastMessage!.id}`,
        actor: c.lastMessage!.senderName,
        text: `Message in ${c.title}: ${c.lastMessage!.text.slice(0, 60)}`,
        createdAt: c.lastMessage!.createdAt,
        kind: 'message' as const,
      })),
    ...recentMeetings.slice(0, 3).map((m) => ({
      id: `mtg-${m.id}`,
      actor: m.title,
      text: `Meeting (${m.status}) · ${m.participants} participant(s)`,
      createdAt: m.createdAt,
      kind: 'meeting' as const,
    })),
    ...recentFiles.slice(0, 2).map((f) => ({
      id: `file-${f.id}`,
      actor: 'You',
      text: `Uploaded ${f.originalName}`,
      createdAt: f.createdAt.toISOString(),
      kind: 'file' as const,
    })),
  ]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 6)

  return {
    upcomingMeetings,
    recentMeetings,
    recentConversations,
    recentActivity,
    unreadMessagesCount: totalUnread,
  }
}
