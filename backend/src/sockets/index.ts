import type { Server as HttpServer } from 'http'
import { Server, type Socket } from 'socket.io'
import { env } from '../config/env'
import { prisma } from '../config/db'
import { verifyAccessToken } from '../utils/jwt'
import { SOCKET_EVENTS } from './events'
import { registerChatHandlers } from './handlers/chat.handler'
import { registerMeetingHandlers } from './handlers/meeting.handler'

export interface AuthenticatedSocket extends Socket {
  data: {
    userId: string
    email: string
    name: string
    meetingRooms?: Set<string>
  }
}

let ioInstance: Server | null = null

export function getIO(): Server {
  if (!ioInstance) {
    throw new Error('Socket.IO server has not been initialized')
  }
  return ioInstance
}

const activeUserSockets = new Map<string, Set<string>>()

export function getOnlineUserIds(): string[] {
  return Array.from(activeUserSockets.keys())
}

export function initSocketServer(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    cors: {
      origin: env.corsOrigins,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  })

  io.use(async (socket, next) => {
    try {
      const rawToken =
        (socket.handshake.auth?.token as string | undefined) ||
        (socket.handshake.headers.authorization?.startsWith('Bearer ')
          ? socket.handshake.headers.authorization.slice(7).trim()
          : undefined)

      if (!rawToken) {
        return next(new Error('Authentication token required'))
      }

      const payload = verifyAccessToken(rawToken)
      const user = await prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, email: true, name: true, isVerified: true },
      })

      if (!user || !user.isVerified) {
        return next(new Error('Unauthorized socket connection'))
      }

      socket.data.userId = user.id
      socket.data.email = user.email
      socket.data.name = user.name
      socket.data.meetingRooms = new Set<string>()
      return next()
    } catch {
      return next(new Error('Invalid or expired authentication token'))
    }
  })

  io.on('connection', async (socket: AuthenticatedSocket) => {
    const userId = socket.data.userId
    socket.join(`user:${userId}`)

    let sockets = activeUserSockets.get(userId)
    const wasOffline = !sockets || sockets.size === 0
    if (!sockets) {
      sockets = new Set()
      activeUserSockets.set(userId, sockets)
    }
    sockets.add(socket.id)

    if (wasOffline) {
      await prisma.user
        .update({
          where: { id: userId },
          data: { isOnline: true, lastSeenAt: new Date() },
        })
        .catch(() => {})
      io.emit(SOCKET_EVENTS.USER_ONLINE, { userId, isOnline: true })
      io.emit(SOCKET_EVENTS.USER_PRESENCE_UPDATE, { userId, isOnline: true })
    }

    await registerChatHandlers(io, socket)
    await registerMeetingHandlers(io, socket)

    socket.on('disconnect', async () => {
      const userSockets = activeUserSockets.get(userId)
      if (userSockets) {
        userSockets.delete(socket.id)
        if (userSockets.size === 0) {
          activeUserSockets.delete(userId)
          const lastSeenAt = new Date()
          await prisma.user
            .update({
              where: { id: userId },
              data: { isOnline: false, lastSeenAt },
            })
            .catch(() => {})
          io.emit(SOCKET_EVENTS.USER_OFFLINE, { userId, isOnline: false, lastSeenAt })
          io.emit(SOCKET_EVENTS.USER_PRESENCE_UPDATE, { userId, isOnline: false, lastSeenAt })
        }
      }
    })
  })

  ioInstance = io
  return io
}
