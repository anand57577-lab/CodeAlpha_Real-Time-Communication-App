import { prisma } from '../../config/db'
import { getIO } from '../../sockets'
import { SOCKET_EVENTS } from '../../sockets/events'
import { AppError } from '../../utils/appError'
import { formatUserSummary } from '../users/users.service'

async function assertMembership(conversationId: string, userId: string) {
  const member = await prisma.conversationMember.findUnique({
    where: {
      conversationId_userId: { conversationId, userId },
    },
    include: {
      conversation: true,
    },
  })
  if (!member) {
    const exists = await prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { id: true },
    })
    if (!exists) {
      throw AppError.notFound('Conversation not found')
    }
    throw AppError.forbidden('You do not have access to this conversation')
  }
  return member
}

function formatMessage(
  msg: {
    id: string
    conversationId: string
    senderId: string
    type: string
    content: string
    replyToId: string | null
    editedAt: Date | null
    deletedAt: Date | null
    createdAt: Date
    sender: { id: string; name: string; profile?: { avatarUrl: string | null } | null }
    replyTo?: {
      id: string
      content: string
      deletedAt: Date | null
      sender: { name: string }
    } | null
    attachments?: Array<{
      id: string
      fileId: string | null
      fileName: string
      mimeType: string
      sizeBytes: number
      url: string
    }>
    receipts?: Array<{ userId: string; status: string }>
  },
  viewerId?: string
) {
  const otherReceipts = msg.receipts?.filter((r) => r.userId !== msg.senderId) ?? []
  const status: 'sent' | 'delivered' | 'read' = otherReceipts.some((r) => r.status === 'READ')
    ? 'read'
    : otherReceipts.some((r) => r.status === 'DELIVERED')
    ? 'delivered'
    : 'sent'

  return {
    id: msg.id,
    conversationId: msg.conversationId,
    senderId: msg.senderId,
    sender: {
      id: msg.sender.id,
      name: msg.sender.name,
      avatar: msg.sender.profile?.avatarUrl ?? undefined,
    },
    type: msg.type,
    text: msg.deletedAt ? 'This message was deleted' : msg.content,
    replyToId: msg.replyToId,
    replyTo: msg.replyTo
      ? {
          id: msg.replyTo.id,
          text: msg.replyTo.deletedAt ? 'This message was deleted' : msg.replyTo.content,
          senderName: msg.replyTo.sender.name,
        }
      : null,
    attachments: msg.deletedAt ? [] : msg.attachments ?? [],
    editedAt: msg.editedAt?.toISOString() ?? null,
    deletedAt: msg.deletedAt?.toISOString() ?? null,
    createdAt: msg.createdAt.toISOString(),
    status: viewerId && msg.senderId !== viewerId ? 'read' : status,
  }
}

async function formatConversationForUser(
  conversation: {
    id: string
    type: 'DIRECT' | 'GROUP'
    title: string | null
    avatarUrl: string | null
    lastMessageAt: Date | null
    members: Array<{
      userId: string
      role: 'OWNER' | 'ADMIN' | 'MEMBER'
      lastReadAt: Date
      user: Parameters<typeof formatUserSummary>[0]
    }>
    messages: Array<{
      id: string
      content: string
      senderId: string
      type: string
      deletedAt: Date | null
      createdAt: Date
    }>
  },
  userId: string
) {
  const selfMember = conversation.members.find((m) => m.userId === userId)
  const peer = conversation.members.find((m) => m.userId !== userId)?.user

  const unreadCount = selfMember
    ? await prisma.message.count({
        where: {
          conversationId: conversation.id,
          deletedAt: null,
          senderId: { not: userId },
          createdAt: { gt: selfMember.lastReadAt },
        },
      })
    : 0

  const lastMsg = conversation.messages[0]

  return {
    id: conversation.id,
    type: conversation.type,
    title:
      conversation.type === 'GROUP'
        ? conversation.title || 'Group chat'
        : peer?.name || 'Direct conversation',
    avatar:
      conversation.type === 'GROUP'
        ? conversation.avatarUrl ?? undefined
        : peer?.profile?.avatarUrl ?? undefined,
    online: conversation.type === 'DIRECT' ? Boolean(peer?.isOnline) : false,
    lastMessage: lastMsg
      ? {
          id: lastMsg.id,
          text: lastMsg.deletedAt ? 'This message was deleted' : lastMsg.content,
          senderId: lastMsg.senderId,
          createdAt: lastMsg.createdAt.toISOString(),
          type: lastMsg.type,
        }
      : null,
    lastMessageAt: conversation.lastMessageAt?.toISOString() ?? null,
    unreadCount,
    members: conversation.members.map((m) => ({
      userId: m.userId,
      role: m.role,
      user: formatUserSummary(m.user),
    })),
  }
}

export async function listConversations(userId: string) {
  const rows = await prisma.conversation.findMany({
    where: {
      members: { some: { userId } },
    },
    include: {
      members: {
        include: { user: { include: { profile: true } } },
      },
      messages: {
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
    },
    orderBy: [{ lastMessageAt: 'desc' }, { updatedAt: 'desc' }],
  })

  return Promise.all(rows.map((c) => formatConversationForUser(c, userId)))
}

export async function createOrGetConversation(
  userId: string,
  input: {
    type: 'DIRECT' | 'GROUP'
    participantId?: string
    title?: string
    memberIds?: string[]
  }
) {
  if (input.type === 'DIRECT') {
    const peerId = input.participantId!
    if (peerId === userId) {
      throw AppError.badRequest('Cannot start a direct conversation with yourself')
    }
    const peer = await prisma.user.findFirst({
      where: { id: peerId, isVerified: true },
      select: { id: true },
    })
    if (!peer) {
      throw AppError.notFound('Target user not found')
    }

    const existing = await prisma.conversation.findFirst({
      where: {
        type: 'DIRECT',
        AND: [
          { members: { some: { userId } } },
          { members: { some: { userId: peerId } } },
        ],
      },
      include: {
        members: { include: { user: { include: { profile: true } } } },
        messages: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    })

    if (existing && existing.members.length === 2) {
      return formatConversationForUser(existing, userId)
    }

    const created = await prisma.conversation.create({
      data: {
        type: 'DIRECT',
        createdById: userId,
        members: {
          create: [
            { userId, role: 'OWNER' },
            { userId: peerId, role: 'MEMBER' },
          ],
        },
      },
      include: {
        members: { include: { user: { include: { profile: true } } } },
        messages: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    })

    const formatted = await formatConversationForUser(created, userId)
    try {
      const io = getIO()
      const peerFormatted = await formatConversationForUser(created, peerId)
      io.to(`user:${peerId}`).emit('conversation:new', peerFormatted)
    } catch {
      // Socket server may not be running in isolated HTTP tests
    }
    return formatted
  }

  const uniqueMemberIds = Array.from(
    new Set((input.memberIds ?? []).filter((id) => id !== userId))
  )
  const validUsers = await prisma.user.findMany({
    where: { id: { in: uniqueMemberIds }, isVerified: true },
    select: { id: true },
  })
  if (validUsers.length === 0) {
    throw AppError.badRequest('At least one valid verified member is required')
  }

  const created = await prisma.conversation.create({
    data: {
      type: 'GROUP',
      title: input.title!.trim(),
      createdById: userId,
      members: {
        create: [
          { userId, role: 'OWNER' },
          ...validUsers.map((u) => ({ userId: u.id, role: 'MEMBER' as const })),
        ],
      },
    },
    include: {
      members: { include: { user: { include: { profile: true } } } },
      messages: { orderBy: { createdAt: 'desc' }, take: 1 },
    },
  })

  try {
    const io = getIO()
    for (const member of created.members) {
      if (member.userId !== userId) {
        const payload = await formatConversationForUser(created, member.userId)
        io.to(`user:${member.userId}`).emit('conversation:new', payload)
      }
    }
  } catch {
    // Ignore when socket server is inactive
  }

  return formatConversationForUser(created, userId)
}

export async function getConversationDetails(conversationId: string, userId: string) {
  await assertMembership(conversationId, userId)

  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: {
      members: { include: { user: { include: { profile: true } } } },
      messages: { orderBy: { createdAt: 'desc' }, take: 1 },
    },
  })

  if (!conversation) {
    throw AppError.notFound('Conversation not found')
  }

  const sharedAttachments = await prisma.messageAttachment.findMany({
    where: {
      message: {
        conversationId,
        deletedAt: null,
      },
    },
    orderBy: { message: { createdAt: 'desc' } },
    take: 30,
  })

  return {
    ...(await formatConversationForUser(conversation, userId)),
    sharedAttachments,
  }
}

export async function addGroupMember(conversationId: string, actorId: string, targetUserId: string) {
  const actor = await assertMembership(conversationId, actorId)
  if (actor.conversation.type !== 'GROUP') {
    throw AppError.badRequest('Members can only be added to group conversations')
  }
  if (actor.role !== 'OWNER' && actor.role !== 'ADMIN') {
    throw AppError.forbidden('Only group owners or admins can add members')
  }

  const target = await prisma.user.findFirst({
    where: { id: targetUserId, isVerified: true },
    select: { id: true },
  })
  if (!target) throw AppError.notFound('User not found')

  await prisma.conversationMember.upsert({
    where: { conversationId_userId: { conversationId, userId: targetUserId } },
    create: { conversationId, userId: targetUserId, role: 'MEMBER' },
    update: {},
  })

  return getConversationDetails(conversationId, actorId)
}

export async function removeGroupMember(conversationId: string, actorId: string, targetUserId: string) {
  const actor = await assertMembership(conversationId, actorId)
  if (actor.conversation.type !== 'GROUP') {
    throw AppError.badRequest('Members can only be removed from group conversations')
  }
  if (actorId !== targetUserId && actor.role !== 'OWNER' && actor.role !== 'ADMIN') {
    throw AppError.forbidden('Only group owners or admins can remove other members')
  }

  const targetMember = await prisma.conversationMember.findUnique({
    where: { conversationId_userId: { conversationId, userId: targetUserId } },
  })
  if (!targetMember) {
    throw AppError.notFound('Member not in conversation')
  }
  if (targetMember.role === 'OWNER' && actorId !== targetUserId) {
    throw AppError.forbidden('Cannot remove the group owner')
  }

  await prisma.conversationMember.delete({
    where: { conversationId_userId: { conversationId, userId: targetUserId } },
  })

  return { removed: true, userId: targetUserId }
}

export async function listMessages(
  conversationId: string,
  userId: string,
  opts: { before?: string; limit?: number; search?: string }
) {
  await assertMembership(conversationId, userId)
  const limit = Math.min(Math.max(opts.limit ?? 30, 1), 100)

  let beforeDate: Date | undefined
  if (opts.before) {
    const cursorMsg = await prisma.message.findUnique({
      where: { id: opts.before },
      select: { createdAt: true },
    })
    beforeDate = cursorMsg?.createdAt
  }

  const rows = await prisma.message.findMany({
    where: {
      conversationId,
      ...(beforeDate ? { createdAt: { lt: beforeDate } } : {}),
      ...(opts.search
        ? {
            deletedAt: null,
            content: { contains: opts.search, mode: 'insensitive' },
          }
        : {}),
    },
    include: {
      sender: { select: { id: true, name: true, profile: { select: { avatarUrl: true } } } },
      replyTo: {
        select: {
          id: true,
          content: true,
          deletedAt: true,
          sender: { select: { name: true } },
        },
      },
      attachments: true,
      receipts: { select: { userId: true, status: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: limit + 1,
  })

  const hasMore = rows.length > limit
  const items = (hasMore ? rows.slice(0, limit) : rows).reverse()

  return {
    items: items.map((m) => formatMessage(m, userId)),
    hasMore,
    nextCursor: hasMore ? items[0]?.id ?? null : null,
  }
}

export async function sendMessage(
  conversationId: string,
  userId: string,
  input: {
    content: string
    type?: 'TEXT' | 'IMAGE' | 'FILE'
    replyToId?: string
    attachments?: Array<{
      fileId?: string
      fileName: string
      mimeType: string
      sizeBytes: number
      url: string
    }>
  }
) {
  await assertMembership(conversationId, userId)

  if (input.replyToId) {
    const replyTarget = await prisma.message.findFirst({
      where: { id: input.replyToId, conversationId },
      select: { id: true },
    })
    if (!replyTarget) {
      throw AppError.badRequest('Referenced reply message does not belong to this conversation')
    }
  }

  const members = await prisma.conversationMember.findMany({
    where: { conversationId },
    select: { userId: true },
  })

  const now = new Date()
  const message = await prisma.message.create({
    data: {
      conversationId,
      senderId: userId,
      type:
        input.type ??
        (input.attachments?.length
          ? input.attachments[0].mimeType.startsWith('image/')
            ? 'IMAGE'
            : 'FILE'
          : 'TEXT'),
      content: input.content,
      replyToId: input.replyToId ?? null,
      attachments: input.attachments?.length
        ? {
            create: input.attachments.map((att) => ({
              fileId: att.fileId ?? null,
              fileName: att.fileName,
              mimeType: att.mimeType,
              sizeBytes: att.sizeBytes,
              url: att.url,
            })),
          }
        : undefined,
      receipts: {
        create: members.map((m) => ({
          userId: m.userId,
          status: m.userId === userId ? 'READ' : 'DELIVERED',
        })),
      },
    },
    include: {
      sender: { select: { id: true, name: true, profile: { select: { avatarUrl: true } } } },
      replyTo: {
        select: {
          id: true,
          content: true,
          deletedAt: true,
          sender: { select: { name: true } },
        },
      },
      attachments: true,
      receipts: { select: { userId: true, status: true } },
    },
  })

  await prisma.$transaction([
    prisma.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: now },
    }),
    prisma.conversationMember.update({
      where: { conversationId_userId: { conversationId, userId } },
      data: { lastReadAt: now },
    }),
  ])

  const formatted = formatMessage(message, userId)

  try {
    const io = getIO()
    io.to(`conversation:${conversationId}`).emit(SOCKET_EVENTS.MESSAGE_NEW, formatted)
    for (const m of members) {
      if (m.userId !== userId) {
        io.to(`user:${m.userId}`).emit(SOCKET_EVENTS.MESSAGE_NEW, formatted)
      }
    }
  } catch {
    // Ignore if socket server not initialized in HTTP-only test
  }

  return formatted
}

export async function editMessage(
  conversationId: string,
  messageId: string,
  userId: string,
  content: string
) {
  await assertMembership(conversationId, userId)

  const existing = await prisma.message.findFirst({
    where: { id: messageId, conversationId },
  })
  if (!existing) throw AppError.notFound('Message not found')
  if (existing.senderId !== userId) {
    throw AppError.forbidden('You can only edit your own messages')
  }
  if (existing.deletedAt) {
    throw AppError.badRequest('Deleted messages cannot be edited')
  }

  const updated = await prisma.message.update({
    where: { id: messageId },
    data: { content, editedAt: new Date() },
    include: {
      sender: { select: { id: true, name: true, profile: { select: { avatarUrl: true } } } },
      replyTo: {
        select: {
          id: true,
          content: true,
          deletedAt: true,
          sender: { select: { name: true } },
        },
      },
      attachments: true,
      receipts: { select: { userId: true, status: true } },
    },
  })

  const formatted = formatMessage(updated, userId)
  try {
    getIO().to(`conversation:${conversationId}`).emit(SOCKET_EVENTS.MESSAGE_EDIT, formatted)
  } catch {}
  return formatted
}

export async function deleteMessage(conversationId: string, messageId: string, userId: string) {
  const member = await assertMembership(conversationId, userId)

  const existing = await prisma.message.findFirst({
    where: { id: messageId, conversationId },
  })
  if (!existing) throw AppError.notFound('Message not found')

  const isPrivileged = member.role === 'OWNER' || member.role === 'ADMIN'
  if (existing.senderId !== userId && !isPrivileged) {
    throw AppError.forbidden('You do not have permission to delete this message')
  }

  const deletedAt = new Date()
  await prisma.message.update({
    where: { id: messageId },
    data: { deletedAt, content: 'This message was deleted' },
  })

  const payload = { id: messageId, conversationId, deletedAt: deletedAt.toISOString() }
  try {
    getIO().to(`conversation:${conversationId}`).emit(SOCKET_EVENTS.MESSAGE_DELETE, payload)
  } catch {}
  return payload
}

export async function markConversationRead(conversationId: string, userId: string) {
  await assertMembership(conversationId, userId)
  const now = new Date()

  await prisma.$transaction([
    prisma.conversationMember.update({
      where: { conversationId_userId: { conversationId, userId } },
      data: { lastReadAt: now },
    }),
    prisma.messageReceipt.updateMany({
      where: {
        userId,
        message: { conversationId },
        status: { not: 'READ' },
      },
      data: { status: 'READ' },
    }),
  ])

  try {
    getIO().to(`conversation:${conversationId}`).emit(SOCKET_EVENTS.MESSAGE_READ, {
      conversationId,
      userId,
      readAt: now.toISOString(),
    })
  } catch {}

  return { conversationId, readAt: now.toISOString() }
}
