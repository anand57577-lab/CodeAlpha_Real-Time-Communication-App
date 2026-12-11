import type { Server } from 'socket.io'
import { prisma } from '../../config/db'
import * as chatService from '../../modules/chat/chat.service'
import type { AuthenticatedSocket } from '../index'
import { SOCKET_EVENTS } from '../events'

export async function registerChatHandlers(_io: Server, socket: AuthenticatedSocket) {
  const userId = socket.data.userId

  const memberships = await prisma.conversationMember.findMany({
    where: { userId },
    select: { conversationId: true },
  })
  for (const m of memberships) {
    socket.join(`conversation:${m.conversationId}`)
  }

  socket.on(SOCKET_EVENTS.CHAT_JOIN, async (payload: { conversationId?: string }, ack?: (res: unknown) => void) => {
    try {
      const conversationId = payload?.conversationId
      if (!conversationId) return ack?.({ ok: false, message: 'conversationId is required' })

      const member = await prisma.conversationMember.findUnique({
        where: { conversationId_userId: { conversationId, userId } },
      })
      if (!member) return ack?.({ ok: false, message: 'Access denied' })

      socket.join(`conversation:${conversationId}`)
      ack?.({ ok: true })
    } catch (err) {
      ack?.({ ok: false, message: err instanceof Error ? err.message : 'Failed to join chat' })
    }
  })

  socket.on(SOCKET_EVENTS.CHAT_LEAVE, (payload: { conversationId?: string }) => {
    if (payload?.conversationId) {
      socket.leave(`conversation:${payload.conversationId}`)
    }
  })

  socket.on(
    SOCKET_EVENTS.MESSAGE_SEND,
    async (
      payload: {
        conversationId?: string
        content?: string
        type?: 'TEXT' | 'IMAGE' | 'FILE'
        replyToId?: string
        attachments?: Array<{
          fileId?: string
          fileName: string
          mimeType: string
          sizeBytes: number
          url: string
        }>
      },
      ack?: (res: unknown) => void
    ) => {
      try {
        if (!payload?.conversationId) {
          return ack?.({ ok: false, message: 'conversationId is required' })
        }
        const message = await chatService.sendMessage(payload.conversationId, userId, {
          content: payload.content ?? '',
          type: payload.type,
          replyToId: payload.replyToId,
          attachments: payload.attachments,
        })
        ack?.({ ok: true, data: message })
      } catch (err) {
        ack?.({ ok: false, message: err instanceof Error ? err.message : 'Failed to send message' })
      }
    }
  )

  socket.on(
    SOCKET_EVENTS.MESSAGE_READ,
    async (payload: { conversationId?: string }, ack?: (res: unknown) => void) => {
      try {
        if (!payload?.conversationId) return
        const res = await chatService.markConversationRead(payload.conversationId, userId)
        ack?.({ ok: true, data: res })
      } catch (err) {
        ack?.({ ok: false, message: err instanceof Error ? err.message : 'Failed to mark read' })
      }
    }
  )

  socket.on(SOCKET_EVENTS.MESSAGE_TYPING, async (payload: { conversationId?: string }) => {
    if (!payload?.conversationId) return
    const member = await prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId: payload.conversationId, userId } },
      select: { id: true },
    })
    if (!member) return
    socket.to(`conversation:${payload.conversationId}`).emit(SOCKET_EVENTS.MESSAGE_TYPING, {
      conversationId: payload.conversationId,
      userId,
      name: socket.data.name,
    })
  })

  socket.on(SOCKET_EVENTS.MESSAGE_STOP_TYPING, async (payload: { conversationId?: string }) => {
    if (!payload?.conversationId) return
    socket.to(`conversation:${payload.conversationId}`).emit(SOCKET_EVENTS.MESSAGE_STOP_TYPING, {
      conversationId: payload.conversationId,
      userId,
    })
  })
}
