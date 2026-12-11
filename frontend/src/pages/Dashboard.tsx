import { useCallback, useEffect, useState } from 'react'
import { ArrowUpRight, CalendarDays, Clock3, MessageCircle, Plus, Users, Video } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import PageHeader from '../components/ui/PageHeader'
import Button from '../components/ui/Button'
import { PullToRefresh, SkeletonRows } from '../components/ui/Loaders'
import { useAppStore } from '../store/useAppStore'
import { apiRequest } from '../services/api'

type DashboardData = {
  upcomingMeetings: Array<{
    id: string
    meetingCode: string
    title: string
    status: string
    scheduledAt: string
    participants: number
    shareUrl: string
  }>
  recentConversations: Array<{
    id: string
    type: 'DIRECT' | 'GROUP'
    title: string
    unreadCount: number
    online: boolean
    lastMessage: { id: string; text: string; createdAt: string } | null
  }>
  recentActivity: Array<{
    id: string
    actor: string
    text: string
    createdAt: string
    kind: 'message' | 'meeting' | 'file'
  }>
  unreadMessagesCount: number
}

function formatDayMonth(iso: string) {
  const d = new Date(iso)
  return {
    day: String(d.getDate()).padStart(2, '0'),
    month: d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
    time: d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  }
}

function formatRelative(iso: string) {
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (diffMin < 1) return 'Just now'
  if (diffMin < 60) return `${diffMin} min ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export default function Dashboard() {
  const user = useAppStore((s) => s.user)
  const navigate = useNavigate()
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadDashboard = useCallback(async () => {
    try {
      setError(null)
      const res = await apiRequest<DashboardData>('/users/me/dashboard')
      setData(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadDashboard()
  }, [loadDashboard])

  const dayLabel = new Date().toLocaleDateString('en-US', { weekday: 'long' }).toUpperCase()
  const tileColors = ['', 'date-lavender', 'date-dark']
  const avatarColors = ['yellow', 'lavender', 'grey', 'dark']

  return (
    <PullToRefresh onRefresh={loadDashboard}>
      <PageHeader
        eyebrow={`${dayLabel}, YOUR WORKSPACE`}
        title={`Good to see you, ${user?.name?.split(' ')[0] || 'there'}.`}
        description="A little space to get everyone on the same page."
        action={
          <Button onClick={() => navigate('/app/meetings?create=1')}>
            <Plus size={17} /> New meeting
          </Button>
        }
      />

      <div className="dashboard-hero">
        <div>
          <span className="hero-kicker">YOUR TEAM, RIGHT HERE</span>
          <h2>
            Make today
            <br />a good meeting.
          </h2>
          <p>Start a room, invite your people and get into the good stuff.</p>
          <Link to="/app/meetings" className="btn btn-dark">
            Start a meeting <ArrowUpRight size={17} />
          </Link>
        </div>
        <div className="dashboard-hero-art">
          <div className="hero-art-circle">✳</div>
          <div className="hero-art-label">
            ROOM FOR
            <br />
            GOOD IDEAS.
          </div>
        </div>
      </div>

      <div className="quick-grid">
        <Link to="/app/meetings" className="quick-card">
          <span className="quick-icon quick-yellow">
            <Video />
          </span>
          <span>
            <b>Start a meeting</b>
            <small>Get together instantly</small>
          </span>
          <ArrowUpRight />
        </Link>
        <Link to="/app/chats" className="quick-card">
          <span className="quick-icon quick-lavender">
            <MessageCircle />
          </span>
          <span>
            <b>
              Send a message
              {data && data.unreadMessagesCount > 0 ? ` (${data.unreadMessagesCount} unread)` : ''}
            </b>
            <small>Pick up a conversation</small>
          </span>
          <ArrowUpRight />
        </Link>
        <Link to="/app/contacts" className="quick-card">
          <span className="quick-icon quick-dark">
            <Users />
          </span>
          <span>
            <b>Find your people</b>
            <small>Browse your contacts</small>
          </span>
          <ArrowUpRight />
        </Link>
      </div>

      {error && (
        <div className="panel" style={{ marginBottom: 16 }}>
          <div className="flex-between">
            <span className="text-sm">{error}</span>
            <Button variant="outline" onClick={loadDashboard}>
              Retry
            </Button>
          </div>
        </div>
      )}

      <div className="dashboard-columns">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">ON THE CALENDAR</span>
              <h3>Active &amp; upcoming meetings</h3>
            </div>
            <Link to="/app/meetings" className="subtle-link">
              See all <ArrowUpRight size={14} />
            </Link>
          </div>
          {loading ? (
            <SkeletonRows count={3} />
          ) : data && data.upcomingMeetings.length > 0 ? (
            data.upcomingMeetings.map((m, idx) => {
              const dt = formatDayMonth(m.scheduledAt)
              return (
                <div
                  className="meeting-list-item"
                  key={m.id}
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/app/meeting/${m.meetingCode}`)}
                >
                  <div className={`date-tile ${tileColors[idx % tileColors.length]}`}>
                    <b>{dt.day}</b>
                    <small>{dt.month}</small>
                  </div>
                  <div className="grow">
                    <b>{m.title}</b>
                    <small>
                      <Clock3 size={13} /> {dt.time} · {m.participants} participant(s)
                    </small>
                  </div>
                  <span className="meeting-pill">{m.status}</span>
                </div>
              )
            })
          ) : (
            <div className="empty-state" style={{ padding: 24 }}>
              <Video size={22} />
              <b>No upcoming meetings</b>
              <p>Create an instant room or schedule one from Meetings.</p>
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">THE LATEST</span>
              <h3>Recent activity</h3>
            </div>
            <button
              className="icon-btn"
              onClick={loadDashboard}
              aria-label="Refresh recent activity"
            >
              <CalendarDays size={17} />
            </button>
          </div>
          {loading ? (
            <SkeletonRows count={3} />
          ) : data && data.recentActivity.length > 0 ? (
            data.recentActivity.map((item, idx) => (
              <div className="activity-row" key={item.id}>
                <span className={`avatar avatar-${avatarColors[idx % avatarColors.length]}`}>
                  {item.actor.slice(0, 2).toUpperCase()}
                </span>
                <div className="grow">
                  <b>{item.actor}</b>
                  <small>{item.text}</small>
                </div>
                <time>{formatRelative(item.createdAt)}</time>
              </div>
            ))
          ) : (
            <div className="empty-state" style={{ padding: 24 }}>
              <MessageCircle size={22} />
              <b>No recent activity yet</b>
              <p>Your recent messages, meetings and shared files will show up here.</p>
            </div>
          )}
        </section>
      </div>

      <div className="bottom-note">
        <div className="note-mark">✳</div>
        <div>
          <b>Good work is a team sport.</b>
          <p>Invite someone into your workspace and make something happen.</p>
        </div>
        <Link to="/app/contacts" className="subtle-link">
          Find people <ArrowUpRight size={15} />
        </Link>
      </div>
    </PullToRefresh>
  )
}
