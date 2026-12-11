import { io, type Socket } from 'socket.io-client'
import { useAppStore } from '../store/useAppStore'

let socket: Socket | null = null
let activeToken: string | null = null

export function connectSocket(token?: string | null) {
  const url = import.meta.env.VITE_SOCKET_URL
  if (import.meta.env.VITE_ENABLE_DEMO_MODE === 'true') return null
  if (!url) {
    throw new Error('VITE_SOCKET_URL is required. Set it in frontend/.env before building.')
  }

  const resolvedToken = token ?? useAppStore.getState().accessToken
  if (!resolvedToken) return null

  if (socket && activeToken === resolvedToken) {
    if (!socket.connected) socket.connect()
    return socket
  }

  if (socket) {
    socket.disconnect()
    socket = null
  }

  activeToken = resolvedToken
  socket = io(url, {
    autoConnect: true,
    withCredentials: true,
    auth: { token: resolvedToken },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 8000,
  })

  socket.on('connect_error', async (err) => {
    if (err.message?.toLowerCase().includes('token')) {
      const latestToken = useAppStore.getState().accessToken
      if (latestToken && socket && latestToken !== activeToken) {
        activeToken = latestToken
        socket.auth = { token: latestToken }
      }
    }
  })

  return socket
}

export function getSocket() {
  return socket
}

export function disconnectSocket() {
  socket?.disconnect()
  socket = null
  activeToken = null
}
