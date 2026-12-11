export type UserPreferences = {
  darkMeetingMode: boolean
  notifyMessages: boolean
  notifyMeetings: boolean
  notifyContacts: boolean
  preferredCameraId: string | null
  preferredMicId: string | null
}

export type User = {
  id: string
  name: string
  email: string
  avatar?: string
  online?: boolean
  isVerified?: boolean
  jobTitle?: string
  bio?: string
  phone?: string
  lastSeenAt?: string | null
  preferences?: UserPreferences
}

export type FileAttachment = {
  id: string
  fileId?: string | null
  fileName: string
  mimeType: string
  sizeBytes: number
  url: string
}

export type Message = {
  id: string
  conversationId: string
  senderId: string
  sender?: { id: string; name: string; avatar?: string }
  type?: 'TEXT' | 'IMAGE' | 'FILE' | 'SYSTEM'
  text: string
  replyToId?: string | null
  replyTo?: { id: string; text: string; senderName: string } | null
  attachments?: FileAttachment[]
  editedAt?: string | null
  deletedAt?: string | null
  createdAt: string
  status?: 'sent' | 'delivered' | 'read'
}

export type ConversationMember = {
  userId: string
  role: 'OWNER' | 'ADMIN' | 'MEMBER'
  user: User
}

export type Conversation = {
  id: string
  type: 'DIRECT' | 'GROUP'
  title: string
  avatar?: string
  online?: boolean
  lastMessage?: {
    id: string
    text: string
    senderId: string
    createdAt: string
    type?: string
  } | null
  lastMessageAt?: string | null
  unreadCount: number
  members: ConversationMember[]
}

export type MeetingRole = 'HOST' | 'CO_HOST' | 'PARTICIPANT'

export type MeetingSettings = {
  waitingRoomEnabled: boolean
  allowGuestJoin: boolean
  muteOnEntry: boolean
  videoOffOnEntry: boolean
  maxParticipants: number
}

export type MeetingPermissions = {
  allowAudio: boolean
  allowVideo: boolean
  allowScreenShare: boolean
  allowWhiteboard: boolean
  allowChat: boolean
  allowFileShare: boolean
  allowPrivateChat: boolean
}

export type MeetingParticipant = {
  id: string
  meetingId: string
  userId: string
  role: MeetingRole
  isMutedByHost: boolean
  canPublishAudio: boolean
  canPublishVideo: boolean
  canScreenShare: boolean
  canWhiteboard: boolean
  canChat: boolean
  isAudioOn: boolean
  isVideoOn: boolean
  isScreenSharing: boolean
  isHandRaised: boolean
  isBanned: boolean
  joinedAt: string
  leftAt?: string | null
  user: User
}

export type MeetingWaitingEntry = {
  id: string
  meetingId: string
  userId: string
  status: 'WAITING' | 'ADMITTED' | 'REJECTED'
  requestedAt: string
  user: User
}

export type Meeting = {
  id: string
  meetingCode: string
  title: string
  description?: string | null
  hostId: string
  date: string
  time: string
  participants: number
  status: 'Upcoming' | 'Completed' | 'Live'
  rawStatus?: 'CREATED' | 'ACTIVE' | 'ENDED'
  isLocked?: boolean
  shareUrl?: string
  scheduledAt?: string | null
  startedAt?: string | null
  endedAt?: string | null
  settings?: MeetingSettings
  permissions?: MeetingPermissions
}

export type UploadedFileItem = {
  id: string
  name: string
  mimeType: string
  sizeBytes: number
  size: string
  type: string
  owner: string
  ownerId: string
  date: string
  createdAt: string
  url: string
}

export type MeetingChatMessage = {
  id: string
  meetingId: string
  senderId: string
  senderName: string
  recipientId?: string | null
  recipientName?: string | null
  scope: 'EVERYONE' | 'PRIVATE' | 'ANNOUNCEMENT'
  content: string
  createdAt: string
}

export type WhiteboardOperation = {
  id: string
  sessionId: string
  userId: string
  seq: number
  type: 'DRAW' | 'ERASE' | 'LINE' | 'SHAPE' | 'TEXT' | 'CLEAR'
  payload: Record<string, unknown>
  isUndone: boolean
  createdAt: string
}
