import { useCallback, useEffect, useMemo, useState } from 'react'
import { MessageCircle, Search, UserPlus, Users, Video } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import PageHeader from '../components/ui/PageHeader'
import { PullToRefresh, PulseDot, RingLoader, SkeletonRows } from '../components/ui/Loaders'
import { useToast } from '../components/ui/Toast'
import { apiRequest } from '../services/api'
import { getSocket } from '../services/socket'
import type { Conversation, Meeting, User } from '../types'

const avatarColors = ['yellow', 'lavender', 'grey', 'dark']

export default function Contacts() {
  const [contacts, setContacts] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState<'chat' | 'video' | null>(null)
  const navigate = useNavigate()
  const pushToast = useToast((state) => state.push)

  const loadContacts = useCallback(async () => {
    setLoading(true)
    try {
      const list = await apiRequest<User[]>('/users')
      setContacts(list)
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to load contacts.', 'error')
    } finally {
      setLoading(false)
    }
  }, [pushToast])

  useEffect(() => {
    loadContacts()
  }, [loadContacts])

  useEffect(() => {
    const socket = getSocket()
    if (!socket) return
    const onPresence = (payload: { userId: string; isOnline: boolean; lastSeenAt?: string }) => {
      setContacts((prev) =>
        prev.map((c) =>
          c.id === payload.userId
            ? { ...c, online: payload.isOnline, lastSeenAt: payload.lastSeenAt ?? c.lastSeenAt }
            : c
        )
      )
    }
    socket.on('user:presence:update', onPresence)
    return () => {
      socket.off('user:presence:update', onPresence)
    }
  }, [])

  const filtered = useMemo(
    () =>
      contacts.filter((c) =>
        `${c.name} ${c.email} ${c.jobTitle || ''}`.toLowerCase().includes(query.toLowerCase())
      ),
    [contacts, query]
  )

  const startChat = async (contactId: string) => {
    setBusyId(contactId)
    setBusyAction('chat')
    try {
      const conversation = await apiRequest<Conversation>('/conversations', {
        method: 'POST',
        body: JSON.stringify({ type: 'DIRECT', participantId: contactId }),
      })
      navigate(`/app/chats/${conversation.id}`)
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not open conversation.', 'error')
    } finally {
      setBusyId(null)
      setBusyAction(null)
    }
  }

  const startVideoCall = async (contact: User) => {
    setBusyId(contact.id)
    setBusyAction('video')
    try {
      const meeting = await apiRequest<Meeting>('/meetings', {
        method: 'POST',
        body: JSON.stringify({
          title: `Call with ${contact.name}`,
          inviteeIds: [contact.id],
        }),
      })
      navigate(`/app/meeting/${meeting.meetingCode}`)
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not start video meeting.', 'error')
    } finally {
      setBusyId(null)
      setBusyAction(null)
    }
  }

  return (
    <PullToRefresh onRefresh={loadContacts}>
    <>
      <PageHeader
        eyebrow="YOUR NETWORK"
        title="People"
        description="The people who make good things happen."
        action={
          <button
            className="btn btn-outline"
            onClick={() => {
              navigator.clipboard?.writeText(`${window.location.origin}/register`)
              pushToast('Registration invite link copied.')
            }}
          >
            <UserPlus size={17} /> Invite someone
          </button>
        }
      />
      <div className="contacts-toolbar">
        <div className="search-box contacts-search">
          <Search size={17} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find someone by name or email"
          />
        </div>
        <span className="text-xs text-muted">{filtered.length} people</span>
      </div>

      {loading ? (
        <div className="panel">
          <SkeletonRows count={4} />
        </div>
      ) : filtered.length === 0 ? (
        <div className="panel empty-state">
          <Users size={24} />
          <b>{query ? 'No matching contacts' : 'No other verified members yet'}</b>
          <p>
            {query
              ? 'Try another name or email address.'
              : 'Invite teammates to register and verify their email to collaborate here.'}
          </p>
        </div>
      ) : (
        <div className="contacts-grid">
          {filtered.map((c, idx) => {
            const initials = c.name
              .split(' ')
              .map((part) => part[0])
              .join('')
              .slice(0, 2)
              .toUpperCase()
            return (
              <article className="contact-card" key={c.id}>
                <div className="contact-card-top">
                  <span
                    className={`avatar avatar-xl avatar-${avatarColors[idx % avatarColors.length]} overflow-hidden`}
                  >
                    {c.avatar ? (
                      <img src={c.avatar} alt={c.name} className="w-full h-full object-cover" />
                    ) : (
                      initials
                    )}
                  </span>
                  {c.online ? (
                    <span className="online-label">
                      <PulseDot /> Online
                    </span>
                  ) : (
                    <span className="offline-label">Offline</span>
                  )}
                </div>
                <h3>{c.name}</h3>
                <p>{c.jobTitle || 'Workspace member'}</p>
                <small>{c.email}</small>
                <div className="contact-actions">
                  <button disabled={busyId === c.id} onClick={() => startChat(c.id)}>
                    {busyId === c.id && busyAction === 'chat' ? <RingLoader size={14} label="Opening"/> : <><MessageCircle size={16} /> Message</>}
                  </button>
                  <button
                    disabled={busyId === c.id}
                    onClick={() => startVideoCall(c)}
                    aria-label={`Call ${c.name}`}
                  >
                    {busyId === c.id && busyAction === 'video' ? <RingLoader size={14} label="Starting"/> : <Video size={16} />}
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </>
    </PullToRefresh>
  )
}
