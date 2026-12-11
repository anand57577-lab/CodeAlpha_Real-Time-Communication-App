import { useCallback, useEffect, useState } from 'react'
import { ArrowUpRight, CalendarDays, Copy, Plus, Video, Users, Clock3, X, Check } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import PageHeader from '../components/ui/PageHeader'
import Button from '../components/ui/Button'
import { PullToRefresh, RingLoader, SkeletonRows } from '../components/ui/Loaders'
import { useToast } from '../components/ui/Toast'
import { apiRequest } from '../services/api'
import { useAppStore } from '../store/useAppStore'

type MeetingHistoryItem = {
  id: string
  meetingCode: string
  title: string
  hostId: string
  status: 'CREATED' | 'ACTIVE' | 'ENDED'
  shareUrl: string
  createdAt: string
  scheduledAt?: string | null
  participants: Array<{ userId: string }>
}
type CreatedMeeting = Pick<MeetingHistoryItem, 'id' | 'meetingCode' | 'title' | 'hostId' | 'status' | 'shareUrl' | 'createdAt'>
export default function Meetings() {
  const [meetings, setMeetings] = useState<MeetingHistoryItem[]>([]); const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false); const [startingCreated, setStartingCreated] = useState(false); const [startingMeetingId, setStartingMeetingId] = useState<string | null>(null)
  const [modal, setModal] = useState(false); const [title, setTitle] = useState('Quick catch-up'); const [joinId, setJoinId] = useState('')
  const [createdMeeting, setCreatedMeeting] = useState<CreatedMeeting | null>(null)
  const [selectedMeeting, setSelectedMeeting] = useState<MeetingHistoryItem | null>(null)
  const currentUser = useAppStore((state) => state.user)
  const navigate = useNavigate(); const pushToast = useToast((state) => state.push)
  const loadMeetings = useCallback(async () => {
    setLoading(true)
    try {
      setMeetings(await apiRequest<MeetingHistoryItem[]>('/meetings/history'))
    } catch (error) {
      pushToast(error instanceof Error ? error.message : 'Could not load meeting history.', 'error')
    } finally {
      setLoading(false)
    }
  }, [pushToast])
  useEffect(() => {
    void loadMeetings()
  }, [loadMeetings])
  const create = async () => {
    setCreating(true)
    try {
      const meeting = await apiRequest<CreatedMeeting>('/meetings', { method: 'POST', body: JSON.stringify({ title }) })
      setCreatedMeeting(meeting)
      setMeetings((items) => [
        { ...meeting, participants: currentUser ? [{ userId: currentUser.id }] : [] },
        ...items.filter((item) => item.id !== meeting.id),
      ])
    } catch (error) {
      pushToast(error instanceof Error ? error.message : 'Could not create meeting.', 'error')
    } finally {
      setCreating(false)
    }
  }
  const startCreatedMeeting = async () => {
    if (!createdMeeting || startingCreated) return
    setStartingCreated(true)
    try {
      await apiRequest(`/meetings/${createdMeeting.meetingCode}/start`, { method: 'POST' })
      navigate(`/app/meeting/${createdMeeting.meetingCode}`)
    } catch (error) {
      pushToast(error instanceof Error ? error.message : 'Could not start meeting.', 'error')
    } finally {
      setStartingCreated(false)
    }
  }
  const startMeeting = async (meeting: MeetingHistoryItem) => {
    if (startingMeetingId) return
    setStartingMeetingId(meeting.id)
    try {
      await apiRequest(`/meetings/${meeting.meetingCode}/start`, { method: 'POST' })
      setSelectedMeeting(null)
      navigate(`/app/meeting/${meeting.meetingCode}`)
    } catch (error) {
      pushToast(error instanceof Error ? error.message : 'Could not start meeting.', 'error')
    } finally {
      setStartingMeetingId(null)
    }
  }
  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value)
      pushToast(`${label} copied.`)
    } catch {
      pushToast(`Could not copy ${label.toLowerCase()}.`, 'error')
    }
  }
  return <PullToRefresh onRefresh={loadMeetings}><><PageHeader eyebrow="BRING EVERYONE TOGETHER" title="Meetings" description="A good conversation can move anything forward." action={<Button onClick={() => setModal(true)}><Plus size={17}/> New meeting</Button>}/>
    <div className="meeting-action-grid"><button className="meeting-action-card action-yellow" onClick={() => { setTitle('Instant meeting'); setModal(true) }}><span className="action-icon"><Video/></span><b>Start an instant meeting</b><small>Open a room and invite your people.</small><ArrowUpRight/></button><div className="meeting-action-card"><span className="action-icon action-purple"><Users/></span><b>Join with a meeting ID</b><small>Have a link or room code? Enter it here.</small><div className="join-inline"><input value={joinId} onChange={e => setJoinId(e.target.value)} placeholder="e.g. room-4821"/><button onClick={() => joinId.trim() ? navigate(`/app/meeting/${joinId.trim()}`) : pushToast('Enter a meeting ID first.', 'error')}>Join <ArrowUpRight size={14}/></button></div></div></div>
    <section className="panel"><div className="panel-heading"><div><span className="eyebrow">YOUR SCHEDULE</span><h3>All meetings</h3></div><span className="text-xs text-muted">{loading ? <RingLoader size={15} label="Loading meetings"/> : `${meetings.length} meetings`}</span></div>{loading ? <div style={{ padding: 16 }}><SkeletonRows count={4}/></div> : meetings.map((m) => {
      const status = m.status === 'ACTIVE' ? 'Live' : m.status === 'CREATED' ? 'Upcoming' : 'Completed'
      const when = new Date(m.scheduledAt || m.createdAt)
      const date = when.toLocaleDateString([], { month: 'short', day: 'numeric' })
      const time = when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      const hostOwnsMeeting = m.hostId === currentUser?.id
      return <div className="meeting-row" key={m.id} onClick={() => setSelectedMeeting(m)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') setSelectedMeeting(m) }} tabIndex={0} role="button" aria-label={`View details for ${m.title}`} style={{ cursor: 'pointer' }}>
        <div className="meeting-date-icon"><CalendarDays/></div><div className="grow"><b>{m.title}</b><small><Clock3 size={13}/> {date} · {time} <span>·</span> <Users size={13}/> {m.participants.length} people</small></div>
        <span className={`status-pill ${status.toLowerCase()}`}>{status}</span>
        {hostOwnsMeeting && m.status === 'CREATED'
          ? <Button variant="outline" loading={startingMeetingId === m.id} onClick={(event) => { event.stopPropagation(); void startMeeting(m) }}>Start</Button>
          : <Button variant="outline" disabled={m.status === 'ENDED'} onClick={(event) => { event.stopPropagation(); if (m.status === 'ACTIVE') navigate(`/app/meeting/${m.meetingCode}`); else setSelectedMeeting(m) }}>{m.status === 'ACTIVE' ? 'Join' : 'Details'}</Button>}
      </div>
    })}</section>
    {selectedMeeting && <div className="modal-backdrop" onClick={() => setSelectedMeeting(null)}><div className="modal-card" onClick={(event) => event.stopPropagation()}>
      <div className="modal-head"><div><span className="eyebrow">{selectedMeeting.hostId === currentUser?.id ? 'HOSTING' : 'MEETING DETAILS'}</span><h3>{selectedMeeting.title}</h3></div><button className="icon-btn" onClick={() => setSelectedMeeting(null)} aria-label="Close meeting details"><X/></button></div>
      <p className="text-muted">Status: {selectedMeeting.status === 'CREATED' ? 'Not started' : selectedMeeting.status === 'ACTIVE' ? 'Live' : 'Ended'}</p>
      <label>Meeting ID<div className="join-inline"><input readOnly value={selectedMeeting.meetingCode}/><button onClick={() => copyText(selectedMeeting.meetingCode, 'Meeting ID')}><Copy size={15}/> Copy</button></div></label>
      <label>Invitation link<div className="join-inline"><input readOnly value={selectedMeeting.shareUrl || `${window.location.origin}/meeting/${selectedMeeting.meetingCode}`}/><button onClick={() => copyText(selectedMeeting.shareUrl || `${window.location.origin}/meeting/${selectedMeeting.meetingCode}`, 'Invitation link')}><Copy size={15}/> Copy</button></div></label>
      {selectedMeeting.hostId === currentUser?.id && selectedMeeting.status === 'CREATED'
        ? <Button className="w-full" loading={startingMeetingId === selectedMeeting.id} onClick={() => void startMeeting(selectedMeeting)}><Check size={17}/> Start meeting</Button>
        : selectedMeeting.status === 'ACTIVE'
          ? <Button className="w-full" onClick={() => navigate(`/app/meeting/${selectedMeeting.meetingCode}`)}>Join meeting <ArrowUpRight size={17}/></Button>
          : <Button className="w-full" variant="outline" onClick={() => setSelectedMeeting(null)}>Close</Button>}
    </div></div>}
    {modal && <div className="modal-backdrop" onClick={() => { setModal(false); setCreatedMeeting(null) }}><div className="modal-card" onClick={e => e.stopPropagation()}><div className="modal-head"><div><span className="eyebrow">{createdMeeting ? 'INVITE PARTICIPANTS' : 'MAKE IT HAPPEN'}</span><h3>{createdMeeting ? 'Meeting is ready' : 'Create a meeting'}</h3></div><button className="icon-btn" onClick={() => { setModal(false); setCreatedMeeting(null) }}><X/></button></div>
      {createdMeeting ? <>
        <p className="text-muted">The room is created but has not started. Share the details, then start the meeting when you are ready.</p>
        <label>Meeting ID<div className="join-inline"><input readOnly value={createdMeeting.meetingCode}/><button onClick={() => copyText(createdMeeting.meetingCode, 'Meeting ID')}><Copy size={15}/> Copy</button></div></label>
        <label>Invitation link<div className="join-inline"><input readOnly value={createdMeeting.shareUrl}/><button onClick={() => copyText(createdMeeting.shareUrl, 'Invitation link')}><Copy size={15}/> Copy</button></div></label>
        <Button className="w-full" loading={startingCreated} onClick={startCreatedMeeting}><Check size={17}/> Start meeting</Button>
      </> : <>
        <label>Meeting name<input value={title} onChange={e => setTitle(e.target.value)} placeholder="What are we talking about?"/></label>
        <div className="modal-info"><Video size={17}/> Your room will be created in a waiting state; it will not start until you choose Start meeting.</div>
        <Button className="w-full" loading={creating} onClick={create}>Create meeting <ArrowUpRight size={17}/></Button>
      </>}
    </div></div>}
  </></PullToRefresh>
}
