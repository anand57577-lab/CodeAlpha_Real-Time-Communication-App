import { create } from 'zustand'
import type { Conversation, Message, User } from '../types'

type AppState = {
  user: User | null
  accessToken: string | null
  authReady: boolean
  setUser: (user: User | null) => void
  setAuth: (user: User | null, accessToken: string | null) => void
  setAuthReady: (ready: boolean) => void
  clearAuth: () => void

  conversations: Conversation[]
  setConversations: (conversations: Conversation[]) => void
  messages: Message[]
  setMessages: (messages: Message[]) => void
  addMessage: (message: Message) => void
  activeConversation: string
  setActiveConversation: (id: string) => void
}

export const useAppStore = create<AppState>((set) => ({
  user: null,
  accessToken: null,
  authReady: false,
  setUser: (user) => set({ user }),
  setAuth: (user, accessToken) => set({ user, accessToken, authReady: true }),
  setAuthReady: (authReady) => set({ authReady }),
  clearAuth: () => set({ user: null, accessToken: null, conversations: [], messages: [], activeConversation: '' }),

  conversations: [],
  setConversations: (conversations) => set({ conversations }),
  messages: [],
  setMessages: (messages) => set({ messages }),
  addMessage: (message) =>
    set((state) => ({
      messages: state.messages.some((m) => m.id === message.id)
        ? state.messages
        : [...state.messages, message],
    })),
  activeConversation: '',
  setActiveConversation: (id) => set({ activeConversation: id }),
}))
