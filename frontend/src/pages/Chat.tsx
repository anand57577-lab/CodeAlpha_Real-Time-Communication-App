import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Edit3,
  FileText,
  Image as ImageIcon,
  Info,
  MessageCircle,
  Paperclip,
  Plus,
  Reply,
  Search,
  Send,
  Smile,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAppStore } from '../store/useAppStore'
import { useToast } from '../components/ui/Toast'
import { InfiniteScroll, PulseDot, RingLoader, SkeletonRows } from '../components/ui/Loaders'
import Button from '../components/ui/Button'
import { apiRequest, apiUpload, getApiBaseUrl } from '../services/api'
import { getSocket } from '../services/socket'
import type { Conversation, FileAttachment, Meeting, Message, User } from '../types'

const EMOJIS = ['👍', '👏', '🎉', '❤️', '😂', '🙌', '🔥', '✅']
const AVATAR_COLORS = ['yellow', 'lavender', 'grey', 'dark']

export default function Chat() {
  const { userId: routeTarget } = useParams()
  const {
    user,
    conversations,
    setConversations,
    messages,
    setMessages,
    addMessage,
    activeConversation,
    setActiveConversation,
  } = useAppStore()

  const [loadingConvos, setLoadingConvos] = useState(true)
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [messageScrollReady, setMessageScrollReady] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [filter, setFilter] = useState<'all' | 'unread' | 'groups'>('all')
  const [search, setSearch] = useState('')
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [showInfo, setShowInfo] = useState(false)
  const [sharedAttachments, setSharedAttachments] = useState<FileAttachment[]>([])
  const [replyTo, setReplyTo] = useState<Message | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [showEmoji, setShowEmoji] = useState(false)
  const [pendingAttachment, setPendingAttachment] = useState<FileAttachment | null>(null)
  const [uploadingFile, setUploadingFile] = useState(false)
  const [downloadingAttachmentId, setDownloadingAttachmentId] = useState<string | null>(null)
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({})

  const [newModal, setNewModal] = useState(false)
  const [newType, setNewType] = useState<'DIRECT' | 'GROUP'>('DIRECT')
  const [groupTitle, setGroupTitle] = useState('')
  const [contacts, setContacts] = useState<User[]>([])
  const [selectedMembers, setSelectedMembers] = useState<string[]>([])
  const [creatingConvo, setCreatingConvo] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const messagesContainerRef = useRef<HTMLDivElement>(null)
  const typingTimerRef = useRef<number | null>(null)
  const pushToast = useToast((state) => state.push)
  const navigate = useNavigate()

  const loadConversations = useCallback(async () => {
    try {
      const list = await apiRequest<Conversation[]>('/conversations')
      setConversations(list)
      return list
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to load conversations.', 'error')
      return []
    } finally {
      setLoadingConvos(false)
    }
  }, [setConversations, pushToast])

  useEffect(() => {
    loadConversations()
  }, [loadConversations])

  // Resolve route param (either conversation ID or user ID)
  useEffect(() => {
    if (loadingConvos) return
    if (!routeTarget) {
      if (activeConversation && conversations.some((c) => c.id === activeConversation)) {
        return
      }
      if (conversations.length > 0 && window.innerWidth > 760) {
        setActiveConversation(conversations[0].id)
      }
      return
    }
    const byId = conversations.find((c) => c.id === routeTarget)
    if (byId) {
      setActiveConversation(byId.id)
      return
    }
    const byPeer = conversations.find(
      (c) => c.type === 'DIRECT' && c.members.some((m) => m.userId === routeTarget)
    )
    if (byPeer) {
      setActiveConversation(byPeer.id)
      navigate(`/app/chats/${byPeer.id}`, { replace: true })
    }
  }, [routeTarget, conversations, loadingConvos, activeConversation, setActiveConversation, navigate])

  const selectedConvo = useMemo(
    () => conversations.find((c) => c.id === activeConversation) || null,
    [conversations, activeConversation]
  )

  const loadMessages = useCallback(
    async (conversationId: string, before?: string) => {
      if (!conversationId) return
      setLoadingMessages(true)
      try {
        const params = new URLSearchParams({ limit: '30' })
        if (before) params.set('before', before)
        const data = await apiRequest<{
          items: Message[]
          hasMore: boolean
          nextCursor: string | null
        }>(`/conversations/${conversationId}/messages?${params.toString()}`)

        if (before) {
          const container = messagesContainerRef.current
          const previousHeight = container?.scrollHeight ?? 0
          const previousTop = container?.scrollTop ?? 0
          setMessages([...data.items, ...useAppStore.getState().messages])
          requestAnimationFrame(() => {
            if (container) container.scrollTop = previousTop + container.scrollHeight - previousHeight
          })
        } else {
          setMessages(data.items)
          requestAnimationFrame(() => {
            messagesEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' })
            setMessageScrollReady(true)
          })
        }
        setHasMore(data.hasMore)
        setNextCursor(data.nextCursor)
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Unable to load messages.', 'error')
      } finally {
        setLoadingMessages(false)
      }
    },
    [setMessages, pushToast]
  )
  const loadEarlierMessages = useCallback(() => {
    if (selectedConvo && nextCursor && !loadingMessages) {
      void loadMessages(selectedConvo.id, nextCursor)
    }
  }, [loadMessages, loadingMessages, nextCursor, selectedConvo])

  useEffect(() => {
    if (!selectedConvo) {
      setMessageScrollReady(false)
      setMessages([])
      return
    }
    setMessageScrollReady(false)
    loadMessages(selectedConvo.id)
    apiRequest(`/conversations/${selectedConvo.id}/read`, { method: 'POST' })
      .then(() => {
        setConversations(
          useAppStore
            .getState()
            .conversations.map((c) => (c.id === selectedConvo.id ? { ...c, unreadCount: 0 } : c))
        )
      })
      .catch(() => {})

    const socket = getSocket()
    socket?.emit('chat:join', { conversationId: selectedConvo.id })
  }, [selectedConvo?.id, loadMessages, setMessages, setConversations])

  useEffect(() => {
    if (showInfo && selectedConvo) {
      apiRequest<Conversation & { sharedAttachments?: FileAttachment[] }>(
        `/conversations/${selectedConvo.id}`
      )
        .then((details) => setSharedAttachments(details.sharedAttachments ?? []))
        .catch(() => {})
    }
  }, [showInfo, selectedConvo])

  // Real-time Socket.IO listeners
  useEffect(() => {
    const socket = getSocket()
    if (!socket) return

    const onNewMessage = (msg: Message) => {
      const state = useAppStore.getState()
      if (msg.conversationId === state.activeConversation) {
        addMessage(msg)
        if (msg.senderId !== state.user?.id) {
          apiRequest(`/conversations/${msg.conversationId}/read`, { method: 'POST' }).catch(() => {})
        }
        window.setTimeout(() => {
          messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
        }, 40)
      }

      const exists = state.conversations.some((c) => c.id === msg.conversationId)
      if (!exists) {
        loadConversations()
        return
      }

      setConversations(
        state.conversations
          .map((c) =>
            c.id === msg.conversationId
              ? {
                  ...c,
                  lastMessage: {
                    id: msg.id,
                    text: msg.text,
                    senderId: msg.senderId,
                    createdAt: msg.createdAt,
                    type: msg.type,
                  },
                  lastMessageAt: msg.createdAt,
                  unreadCount:
                    msg.conversationId === state.activeConversation || msg.senderId === state.user?.id
                      ? c.unreadCount
                      : c.unreadCount + 1,
                }
              : c
          )
          .sort(
            (a, b) =>
              new Date(b.lastMessageAt || 0).getTime() - new Date(a.lastMessageAt || 0).getTime()
          )
      )
    }

    const onEditMessage = (updated: Message) => {
      const state = useAppStore.getState()
      setMessages(state.messages.map((m) => (m.id === updated.id ? updated : m)))
    }

    const onDeleteMessage = (payload: { id: string; conversationId: string; deletedAt: string }) => {
      const state = useAppStore.getState()
      setMessages(
        state.messages.map((m) =>
          m.id === payload.id
            ? { ...m, text: 'This message was deleted', deletedAt: payload.deletedAt, attachments: [] }
            : m
        )
      )
    }

    const onRead = (payload: { conversationId: string; userId: string }) => {
      const state = useAppStore.getState()
      if (payload.conversationId === state.activeConversation && payload.userId !== state.user?.id) {
        setMessages(
          state.messages.map((m) =>
            m.senderId === state.user?.id ? { ...m, status: 'read' } : m
          )
        )
      }
    }

    const onTyping = (payload: { conversationId: string; userId: string; name: string }) => {
      if (payload.conversationId !== useAppStore.getState().activeConversation) return
      if (payload.userId === useAppStore.getState().user?.id) return
      setTypingUsers((prev) => ({ ...prev, [payload.userId]: payload.name }))
    }

    const onStopTyping = (payload: { conversationId: string; userId: string }) => {
      setTypingUsers((prev) => {
        const next = { ...prev }
        delete next[payload.userId]
        return next
      })
    }

    const onPresence = (payload: { userId: string; isOnline: boolean }) => {
      const state = useAppStore.getState()
      setConversations(
        state.conversations.map((c) => {
          const updatedMembers = c.members.map((m) =>
            m.userId === payload.userId ? { ...m, user: { ...m.user, online: payload.isOnline } } : m
          )
          const peer = updatedMembers.find((m) => m.userId !== state.user?.id)?.user
          return {
            ...c,
            members: updatedMembers,
            online: c.type === 'DIRECT' ? Boolean(peer?.online) : c.online,
          }
        })
      )
    }

    const onNewConvo = (convo: Conversation) => {
      const state = useAppStore.getState()
      if (!state.conversations.some((c) => c.id === convo.id)) {
        setConversations([convo, ...state.conversations])
      }
      socket.emit('chat:join', { conversationId: convo.id })
    }

    socket.on('message:new', onNewMessage)
    socket.on('message:edit', onEditMessage)
    socket.on('message:delete', onDeleteMessage)
    socket.on('message:read', onRead)
    socket.on('message:typing', onTyping)
    socket.on('message:stop-typing', onStopTyping)
    socket.on('user:presence:update', onPresence)
    socket.on('conversation:new', onNewConvo)

    return () => {
      socket.off('message:new', onNewMessage)
      socket.off('message:edit', onEditMessage)
      socket.off('message:delete', onDeleteMessage)
      socket.off('message:read', onRead)
      socket.off('message:typing', onTyping)
      socket.off('message:stop-typing', onStopTyping)
      socket.off('user:presence:update', onPresence)
      socket.off('conversation:new', onNewConvo)
    }
  }, [addMessage, loadConversations, setConversations, setMessages])

  const filteredConversations = useMemo(() => {
    return conversations.filter((c) => {
      if (filter === 'unread' && c.unreadCount === 0) return false
      if (filter === 'groups' && c.type !== 'GROUP') return false
      return c.title.toLowerCase().includes(search.toLowerCase())
    })
  }, [conversations, filter, search])

  const emitTyping = () => {
    if (!selectedConvo) return
    const socket = getSocket()
    if (!socket) return
    socket.emit('message:typing', { conversationId: selectedConvo.id })
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current)
    typingTimerRef.current = window.setTimeout(() => {
      socket.emit('message:stop-typing', { conversationId: selectedConvo.id })
    }, 1500)
  }

  const send = async () => {
    if (!selectedConvo || (!text.trim() && !pendingAttachment)) return
    setSending(true)
    try {
      const created = await apiRequest<Message>(`/conversations/${selectedConvo.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          content: text.trim(),
          type: pendingAttachment
            ? pendingAttachment.mimeType.startsWith('image/')
              ? 'IMAGE'
              : 'FILE'
            : 'TEXT',
          replyToId: replyTo?.id,
          attachments: pendingAttachment ? [pendingAttachment] : undefined,
        }),
      })
      addMessage(created)
      setText('')
      setReplyTo(null)
      setPendingAttachment(null)
      setShowEmoji(false)
      getSocket()?.emit('message:stop-typing', { conversationId: selectedConvo.id })
      window.setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
      }, 40)
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to send message.', 'error')
    } finally {
      setSending(false)
    }
  }

  const handleUploadAttachment = async (file?: File) => {
    if (!file) return
    setUploadingFile(true)
    try {
      const formData = new FormData()
      formData.append('file', file)
      const uploaded = await apiUpload<{
        id: string
        name: string
        mimeType: string
        sizeBytes: number
        url: string
      }>('/uploads', formData)
      setPendingAttachment({
        id: uploaded.id,
        fileId: uploaded.id,
        fileName: uploaded.name,
        mimeType: uploaded.mimeType,
        sizeBytes: uploaded.sizeBytes,
        url: uploaded.url,
      })
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to upload attachment.', 'error')
    } finally {
      setUploadingFile(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const saveEdit = async (messageId: string) => {
    if (!selectedConvo || !editValue.trim()) return
    try {
      const updated = await apiRequest<Message>(
        `/conversations/${selectedConvo.id}/messages/${messageId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ content: editValue.trim() }),
        }
      )
      setMessages(messages.map((m) => (m.id === updated.id ? updated : m)))
      setEditingId(null)
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not edit message.', 'error')
    }
  }

  const removeMessage = async (messageId: string) => {
    if (!selectedConvo) return
    try {
      await apiRequest(`/conversations/${selectedConvo.id}/messages/${messageId}`, {
        method: 'DELETE',
      })
      setMessages(
        messages.map((m) =>
          m.id === messageId
            ? { ...m, text: 'This message was deleted', deletedAt: new Date().toISOString(), attachments: [] }
            : m
        )
      )
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not delete message.', 'error')
    }
  }

  const openNewConversationModal = async () => {
    setNewModal(true)
    try {
      const list = await apiRequest<User[]>('/users')
      setContacts(list)
    } catch {
      pushToast('Unable to load contacts.', 'error')
    }
  }

  const createConversation = async () => {
    if (newType === 'DIRECT' && selectedMembers.length !== 1) {
      pushToast('Select one person for a direct message.', 'error')
      return
    }
    if (newType === 'GROUP' && (!groupTitle.trim() || selectedMembers.length === 0)) {
      pushToast('Enter a group name and select at least one member.', 'error')
      return
    }
    setCreatingConvo(true)
    try {
      const created = await apiRequest<Conversation>('/conversations', {
        method: 'POST',
        body: JSON.stringify(
          newType === 'DIRECT'
            ? { type: 'DIRECT', participantId: selectedMembers[0] }
            : { type: 'GROUP', title: groupTitle.trim(), memberIds: selectedMembers }
        ),
      })
      await loadConversations()
      setActiveConversation(created.id)
      navigate(`/app/chats/${created.id}`, { replace: true })
      setNewModal(false)
      setGroupTitle('')
      setSelectedMembers([])
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not create conversation.', 'error')
    } finally {
      setCreatingConvo(false)
    }
  }

  const startCall = async () => {
    if (!selectedConvo) return
    try {
      const inviteeIds = selectedConvo.members
        .filter((m) => m.userId !== user?.id)
        .map((m) => m.userId)
      const meeting = await apiRequest<Meeting>('/meetings', {
        method: 'POST',
        body: JSON.stringify({
          title: selectedConvo.title,
          inviteeIds,
        }),
      })
      navigate(`/app/meeting/${meeting.meetingCode}`)
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not start meeting.', 'error')
    }
  }

  const downloadAttachment = async (att: FileAttachment) => {
    if (att.url.startsWith('http://') || att.url.startsWith('https://')) {
      window.open(att.url, '_blank', 'noopener,noreferrer')
      return
    }
    setDownloadingAttachmentId(att.id)
    try {
      const token = useAppStore.getState().accessToken
      const apiBase = getApiBaseUrl()
      const targetUrl = att.url.startsWith('/api')
        ? `${apiBase.replace(/\/api$/, '')}${att.url}`
        : `${apiBase}/uploads/${att.fileId}/download`
      const res = await fetch(targetUrl, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
      if (!res.ok) throw new Error('Download failed')
      const blob = await res.blob()
      const objectUrl = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = objectUrl
      a.download = att.fileName
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(objectUrl)
    } catch {
      pushToast('Unable to download attachment.', 'error')
    } finally {
      setDownloadingAttachmentId(null)
    }
  }

  const typingText = Object.values(typingUsers).join(', ')

  return (
    <div className="chat-workspace">
      <aside className="chat-list">
        <div className="chat-list-head">
          <div>
            <span className="eyebrow">YOUR PEOPLE</span>
            <h2>Messages</h2>
          </div>
          <button
            className="icon-btn"
            onClick={openNewConversationModal}
            aria-label="New conversation"
            title="New message or group"
          >
            <Plus />
          </button>
        </div>
        <div className="search-box">
          <Search size={16} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search conversations"
          />
        </div>
        <div className="chat-filter">
          <button
            className={filter === 'all' ? 'filter-active' : ''}
            onClick={() => setFilter('all')}
          >
            All
          </button>
          <button
            className={filter === 'unread' ? 'filter-active' : ''}
            onClick={() => setFilter('unread')}
          >
            Unread
          </button>
          <button
            className={filter === 'groups' ? 'filter-active' : ''}
            onClick={() => setFilter('groups')}
          >
            Groups
          </button>
        </div>
        <div style={{ overflowY: 'auto', flex: 1 }}>
          {loadingConvos ? (
            <div style={{ padding: 16 }}>
              <SkeletonRows count={4} />
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="empty-state" style={{ padding: 28 }}>
              <MessageCircle size={22} />
              <b>No conversations</b>
              <p>Start a 1:1 or group chat with your team.</p>
              <Button variant="outline" onClick={openNewConversationModal}>
                New chat
              </Button>
            </div>
          ) : (
            filteredConversations.map((c, idx) => {
              const initials = c.title
                .split(' ')
                .map((x) => x[0])
                .join('')
                .slice(0, 2)
                .toUpperCase()
              return (
                <button
                  key={c.id}
                  className={`conversation-item w-full ${selectedConvo?.id === c.id ? 'selected' : ''}`}
                  onClick={() => {
                    setActiveConversation(c.id)
                    navigate(`/app/chats/${c.id}`, { replace: true })
                  }}
                >
                  <span
                    className={`avatar avatar-${AVATAR_COLORS[idx % AVATAR_COLORS.length]} overflow-hidden`}
                  >
                    {c.avatar ? (
                      <img src={c.avatar} alt={c.title} className="w-full h-full object-cover" />
                    ) : c.type === 'GROUP' ? (
                      <Users size={15} />
                    ) : (
                      initials
                    )}
                    {c.online && <i className="avatar-online" />}
                  </span>
                  <span className="conversation-copy">
                    <b>{c.title}</b>
                    <small>{c.lastMessage?.text || 'No messages yet'}</small>
                  </span>
                  <span className="stack-sm" style={{ alignItems: 'flex-end' }}>
                    <time>
                      {c.lastMessageAt
                        ? new Date(c.lastMessageAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : ''}
                    </time>
                    {c.unreadCount > 0 && (
                      <span
                        className="meeting-pill"
                        style={{ background: '#fff21a', color: '#171717', fontWeight: 700 }}
                      >
                        {c.unreadCount}
                      </span>
                    )}
                  </span>
                </button>
              )
            })
          )}
        </div>
      </aside>

      {selectedConvo ? (
        <section className="chat-main">
          <header className="chat-top">
            <button
              className="icon-btn chat-back"
              onClick={() => {
                setActiveConversation('')
                navigate('/app/chats')
              }}
              aria-label="Back to conversations"
            >
              <ArrowLeft />
            </button>
            <span className="avatar avatar-yellow overflow-hidden">
              {selectedConvo.avatar ? (
                <img
                  src={selectedConvo.avatar}
                  alt={selectedConvo.title}
                  className="w-full h-full object-cover"
                />
              ) : selectedConvo.type === 'GROUP' ? (
                <Users size={16} />
              ) : (
                selectedConvo.title.slice(0, 2).toUpperCase()
              )}
            </span>
            <div className="grow">
              <b>{selectedConvo.title}</b>
              <small>
                {typingText ? (
                  <>
                    <PulseDot color="lavender" /> {typingText} typing...
                  </>
                ) : selectedConvo.type === 'GROUP' ? (
                  `${selectedConvo.members.length} members`
                ) : selectedConvo.online ? (
                  <>
                    <PulseDot /> Active now
                  </>
                ) : (
                  'Offline'
                )}
              </small>
            </div>
            <button className="icon-btn" onClick={startCall} aria-label="Video call">
              <Video />
            </button>
            <button
              className="icon-btn"
              onClick={() => setShowInfo(!showInfo)}
              aria-label="Conversation details"
            >
              <Info />
            </button>
          </header>

          <div className="chat-messages" ref={messagesContainerRef}>
            {loadingMessages && messages.length === 0 ? (
              <SkeletonRows count={4} />
            ) : messages.length === 0 ? (
              <div className="empty-state">
                <MessageCircle size={22} />
                <b>Say hello</b>
                <p>Send the first message in {selectedConvo.title}.</p>
              </div>
            ) : (
              <InfiniteScroll
                hasMore={hasMore && Boolean(nextCursor)}
                loading={loadingMessages}
                onLoadMore={loadEarlierMessages}
                direction="top"
                enabled={messageScrollReady}
              >
              {messages.map((m) => {
                const isOwn = m.senderId === user?.id
                return (
                  <div className={`message ${isOwn ? 'sent' : 'received'}`} key={m.id}>
                    {!isOwn && selectedConvo.type === 'GROUP' && (
                      <small style={{ fontWeight: 700, opacity: 0.75 }}>{m.sender?.name}</small>
                    )}
                    {m.replyTo && (
                      <div
                        style={{
                          fontSize: 11,
                          padding: '6px 8px',
                          borderRadius: 6,
                          background: isOwn ? '#ffffff18' : '#0000000c',
                          borderLeft: '2px solid #a66bff',
                        }}
                      >
                        <b>{m.replyTo.senderName}:</b> {m.replyTo.text}
                      </div>
                    )}
                    {editingId === m.id ? (
                      <div className="inline-flex items-center gap-2">
                        <input
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') saveEdit(m.id)
                            if (e.key === 'Escape') setEditingId(null)
                          }}
                          style={{
                            color: '#171717',
                            background: '#fff',
                            borderRadius: 6,
                            padding: '4px 8px',
                          }}
                        />
                        <button className="icon-btn" onClick={() => saveEdit(m.id)}>
                          <Check size={14} />
                        </button>
                      </div>
                    ) : (
                      m.text && <p>{m.text}</p>
                    )}

                    {m.attachments && m.attachments.length > 0 && (
                      <div className="stack-sm">
                        {m.attachments.map((att) => (
                          <button
                            key={att.id}
                            type="button"
                            disabled={downloadingAttachmentId === att.id}
                            onClick={() => downloadAttachment(att)}
                            className="inline-flex items-center gap-2 text-xs"
                            style={{
                              background: isOwn ? '#ffffff18' : '#fff',
                              border: '1px solid #00000018',
                              borderRadius: 8,
                              padding: '6px 10px',
                              color: isOwn ? '#fff' : '#171717',
                            }}
                          >
                            {downloadingAttachmentId === att.id ? <RingLoader size={14}/> : att.mimeType.startsWith('image/') ? (
                              <ImageIcon size={14} />
                            ) : (
                              <FileText size={14} />
                            )}
                            <span>{att.fileName}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="flex-between" style={{ gap: 10 }}>
                      <span className="inline-flex items-center gap-2" style={{ opacity: 0.7 }}>
                        {!m.deletedAt && (
                          <button
                            type="button"
                            onClick={() => setReplyTo(m)}
                            aria-label="Reply"
                            style={{ background: 'none', border: 0, color: 'inherit', padding: 0 }}
                          >
                            <Reply size={12} />
                          </button>
                        )}
                        {isOwn && !m.deletedAt && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(m.id)
                                setEditValue(m.text)
                              }}
                              aria-label="Edit message"
                              style={{ background: 'none', border: 0, color: 'inherit', padding: 0 }}
                            >
                              <Edit3 size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeMessage(m.id)}
                              aria-label="Delete message"
                              style={{ background: 'none', border: 0, color: 'inherit', padding: 0 }}
                            >
                              <Trash2 size={12} />
                            </button>
                          </>
                        )}
                      </span>
                      <time className="inline-flex items-center gap-1">
                        {m.editedAt ? 'Edited · ' : ''}
                        {new Date(m.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        {isOwn &&
                          (m.status === 'read' ? <CheckCheck size={12} /> : <Check size={12} />)}
                      </time>
                    </div>
                  </div>
                )
              })}
              </InfiniteScroll>
            )}
            <div ref={messagesEndRef} />
          </div>

          {(replyTo || pendingAttachment) && (
            <div
              className="flex-between"
              style={{
                padding: '8px 18px',
                borderTop: '1px solid #eee',
                background: '#fafaf8',
                fontSize: 11,
              }}
            >
              <span>
                {replyTo && (
                  <>
                    Replying to <b>{replyTo.sender?.name || 'message'}</b>: {replyTo.text.slice(0, 60)}
                  </>
                )}
                {pendingAttachment && (
                  <>
                    {' '}
                    Attachment ready: <b>{pendingAttachment.fileName}</b>
                  </>
                )}
              </span>
              <button
                className="icon-btn"
                onClick={() => {
                  setReplyTo(null)
                  setPendingAttachment(null)
                }}
              >
                <X size={14} />
              </button>
            </div>
          )}

          {showEmoji && (
            <div
              style={{
                position: 'absolute',
                bottom: 72,
                right: 24,
                background: '#fff',
                border: '1px solid #eee',
                borderRadius: 10,
                padding: 8,
                display: 'flex',
                gap: 6,
                boxShadow: '0 10px 25px #0001',
                zIndex: 10,
              }}
            >
              {EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setText((prev) => prev + em)}
                  style={{ border: 0, background: 'transparent', fontSize: 18 }}
                >
                  {em}
                </button>
              ))}
            </div>
          )}

          <div className="chat-composer">
            <input
              ref={fileInputRef}
              type="file"
              hidden
              onChange={(e) => handleUploadAttachment(e.target.files?.[0])}
            />
            <button
              className="icon-btn"
              disabled={uploadingFile}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach file"
            >
              {uploadingFile ? <RingLoader size={16}/> : <Paperclip />}
            </button>
            <input
              value={text}
              onChange={(e) => {
                setText(e.target.value)
                emitTyping()
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  send()
                }
              }}
              placeholder={uploadingFile ? 'Uploading attachment...' : 'Write a message...'}
            />
            <button
              className="icon-btn"
              onClick={() => setShowEmoji((v) => !v)}
              aria-label="Emoji picker"
            >
              <Smile />
            </button>
            <button
              className="send-btn"
              disabled={sending}
              onClick={send}
              aria-label="Send message"
            >
              {sending ? <RingLoader size={18}/> : <Send size={18} />}
            </button>
          </div>
        </section>
      ) : (
        <section className="chat-main" style={{ justifyContent: 'center', alignItems: 'center' }}>
          <div className="empty-state">
            <MessageCircle size={28} />
            <b>Select a conversation</b>
            <p>Choose an existing thread or start a new chat or group.</p>
            <Button onClick={openNewConversationModal}>
              <Plus size={16} /> Start conversation
            </Button>
          </div>
        </section>
      )}

      {showInfo && selectedConvo && (
        <aside className="chat-info" style={{ overflowY: 'auto' }}>
          <button className="icon-btn info-close" onClick={() => setShowInfo(false)}>
            <X />
          </button>
          <span className="avatar avatar-xl avatar-yellow">
            {selectedConvo.type === 'GROUP' ? (
              <Users size={24} />
            ) : (
              selectedConvo.title.slice(0, 2).toUpperCase()
            )}
          </span>
          <h3>{selectedConvo.title}</h3>
          <p>
            {selectedConvo.type === 'GROUP'
              ? `${selectedConvo.members.length} members`
              : selectedConvo.online
              ? 'Online'
              : 'Offline'}
          </p>
          <div className="info-actions">
            <button onClick={startCall}>
              <Video /> Video call
            </button>
          </div>
          {selectedConvo.type === 'GROUP' && (
            <div className="w-full" style={{ marginBottom: 16 }}>
              <div className="eyebrow">MEMBERS</div>
              <div className="stack-sm">
                {selectedConvo.members.map((m) => (
                  <div key={m.userId} className="flex-between text-xs">
                    <span>
                      {m.user.name} {m.role !== 'MEMBER' ? `(${m.role.toLowerCase()})` : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="eyebrow">SHARED CONTENT</div>
          {sharedAttachments.length === 0 ? (
            <div className="shared-placeholder">
              <FileText size={16} /> No shared files yet
            </div>
          ) : (
            sharedAttachments.map((att) => (
              <button
                key={att.id}
                disabled={downloadingAttachmentId === att.id}
                onClick={() => downloadAttachment(att)}
                className="shared-placeholder"
                style={{ background: 'none', borderLeft: 0, borderRight: 0, borderBottom: 0 }}
              >
                {downloadingAttachmentId === att.id ? <RingLoader size={16}/> : att.mimeType.startsWith('image/') ? <ImageIcon size={16} /> : <FileText size={16} />}
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {att.fileName}
                </span>
              </button>
            ))
          )}
        </aside>
      )}

      {newModal && (
        <div className="modal-backdrop" onClick={() => setNewModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <span className="eyebrow">NEW THREAD</span>
                <h3>Start a conversation</h3>
              </div>
              <button className="icon-btn" onClick={() => setNewModal(false)}>
                <X />
              </button>
            </div>
            <div className="chat-filter" style={{ paddingLeft: 0 }}>
              <button
                className={newType === 'DIRECT' ? 'filter-active' : ''}
                onClick={() => {
                  setNewType('DIRECT')
                  setSelectedMembers([])
                }}
              >
                Direct message
              </button>
              <button
                className={newType === 'GROUP' ? 'filter-active' : ''}
                onClick={() => {
                  setNewType('GROUP')
                  setSelectedMembers([])
                }}
              >
                Group chat
              </button>
            </div>
            {newType === 'GROUP' && (
              <label>
                Group name
                <input
                  value={groupTitle}
                  onChange={(e) => setGroupTitle(e.target.value)}
                  placeholder="e.g. Product Launch Team"
                />
              </label>
            )}
            <div className="eyebrow" style={{ marginTop: 12 }}>
              SELECT PEOPLE
            </div>
            <div className="stack-sm" style={{ maxHeight: 210, overflowY: 'auto', marginBottom: 16 }}>
              {contacts.map((c) => {
                const picked = selectedMembers.includes(c.id)
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`conversation-item ${picked ? 'selected' : ''}`}
                    style={{ border: '1px solid #eee', borderRadius: 8 }}
                    onClick={() => {
                      if (newType === 'DIRECT') {
                        setSelectedMembers([c.id])
                      } else {
                        setSelectedMembers((prev) =>
                          prev.includes(c.id) ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                        )
                      }
                    }}
                  >
                    <span className="avatar avatar-small">{c.name.slice(0, 2).toUpperCase()}</span>
                    <span className="conversation-copy">
                      <b>{c.name}</b>
                      <small>{c.email}</small>
                    </span>
                    {picked && <Check size={16} />}
                  </button>
                )
              })}
              {contacts.length === 0 && (
                <p className="text-xs text-muted">No other verified contacts available.</p>
              )}
            </div>
            <Button className="w-full" loading={creatingConvo} onClick={createConversation}>
              <UserPlus size={16} /> {newType === 'DIRECT' ? 'Open chat' : 'Create group'}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
