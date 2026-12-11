import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Camera, CameraOff, Copy, MessageSquare, Mic, MicOff, MonitorUp, PhoneOff, Play, Send, Users, X } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { apiRequest } from '../services/api'
import { connectSocket, getSocket } from '../services/socket'
import { useAppStore } from '../store/useAppStore'
import { useToast } from '../components/ui/Toast'
import { PulseDot, RingLoader } from '../components/ui/Loaders'
import '../meeting.css'

type RemoteTile = { userId: string; name: string; stream: MediaStream }
type Participant = {
  id: string
  userId: string
  role: string
  isAudioOn: boolean
  isVideoOn: boolean
  user: { id: string; name: string }
}
type MeetingDetails = {
  id: string
  meetingCode: string
  title: string
  status: 'CREATED' | 'ACTIVE' | 'ENDED'
  hostId: string
  shareUrl?: string
  iceServers?: RTCIceServer[]
  participants?: Participant[]
  permissions?: { allowChat: boolean; allowScreenShare: boolean; allowWhiteboard: boolean }
}
type JoinResult = {
  admitted: boolean
  waitingRoom?: boolean
  hostCanStart?: boolean
  status?: MeetingDetails['status']
  meeting: MeetingDetails
  iceServers?: RTCIceServer[]
}
type WaitingEntry = { userId: string; user: { id: string; name: string }; requestedAt: string }
type ChatMessage = { id: string; senderId: string; content: string; createdAt: string; sender?: { name: string } }

function getVideoSender(peer: RTCPeerConnection) {
  return peer.getTransceivers().find((transceiver) => transceiver.receiver.track.kind === 'video')?.sender
}

export default function MeetingRoom() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const pushToast = useToast((state) => state.push)
  const currentUser = useAppStore((state) => state.user)
  const videoRef = useRef<HTMLVideoElement>(null)
  const localStreamRef = useRef<MediaStream | null>(null)
  const peersRef = useRef(new Map<string, RTCPeerConnection>())
  const remoteStreamsRef = useRef(new Map<string, RemoteTile>())
  const remoteVideoRefs = useRef(new Map<string, HTMLVideoElement>())
  const pendingIceRef = useRef(new Map<string, RTCIceCandidateInit[]>())
  const displayTrackRef = useRef<MediaStreamTrack | null>(null)
  const activatedRef = useRef(false)
  const joiningRef = useRef(false)
  const [meeting, setMeeting] = useState<MeetingDetails | null>(null)
  const [iceServers, setIceServers] = useState<RTCIceServer[]>([])
  const [participants, setParticipants] = useState<Participant[]>([])
  const [isWaitingRoom, setIsWaitingRoom] = useState(false)
  const [waitingParticipants, setWaitingParticipants] = useState<WaitingEntry[]>([])
  const [remoteTiles, setRemoteTiles] = useState<RemoteTile[]>([])
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [mic, setMic] = useState(true)
  const [camera, setCamera] = useState(true)
  const [sharing, setSharing] = useState(false)
  const [panel, setPanel] = useState<'people' | 'chat' | null>(null)
  const [chat, setChat] = useState<ChatMessage[]>([])
  const [chatText, setChatText] = useState('')
  const [startingMeeting, setStartingMeeting] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [mediaError, setMediaError] = useState<string | null>(null)
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false)
  const chatMessagesRef = useRef<HTMLDivElement>(null)
  const isHost = meeting?.hostId === currentUser?.id

  useEffect(() => {
    if (panel === 'chat' && chatMessagesRef.current) {
      chatMessagesRef.current.scrollTop = chatMessagesRef.current.scrollHeight
    }
  }, [chat, panel])

  const createPeer = useCallback((targetUserId: string, servers?: RTCIceServer[]) => {
    const existing = peersRef.current.get(targetUserId)
    if (existing) return existing
    const peer = new RTCPeerConnection({ iceServers: servers ?? iceServers ?? meeting?.iceServers ?? [] })
    const liveTracks = localStreamRef.current?.getTracks().filter((track) => track.readyState === 'live') ?? []
    let hasVideoTrack = false
    liveTracks.forEach((track) => {
      if (track.kind === 'video' && displayTrackRef.current?.readyState === 'live') {
        peer.addTrack(displayTrackRef.current)
        hasVideoTrack = true
      } else {
        peer.addTrack(track, localStreamRef.current!)
        if (track.kind === 'video') hasVideoTrack = true
      }
    })
    if (!hasVideoTrack) peer.addTransceiver('video', { direction: 'sendrecv' })
    peer.onicecandidate = (event) => {
      if (event.candidate) getSocket()?.emit('rtc:ice-candidate', { meetingId: id, targetUserId, candidate: event.candidate })
    }
    peer.ontrack = (event) => {
      const stream = event.streams[0] ?? remoteStreamsRef.current.get(targetUserId)?.stream ?? new MediaStream()
      if (!event.streams[0] && !stream.getTracks().includes(event.track)) stream.addTrack(event.track)
      remoteStreamsRef.current.set(targetUserId, { userId: targetUserId, name: targetUserId, stream })
      setRemoteTiles(Array.from(remoteStreamsRef.current.values()))
    }
    peer.onconnectionstatechange = () => {
      if (peer.connectionState === 'failed') {
        setMediaError('A participant media connection failed. Check network access or configure a TURN relay.')
      }
    }
    peersRef.current.set(targetUserId, peer)
    return peer
  }, [iceServers, id, meeting?.iceServers])

  const activateMeeting = useCallback(async (joined: JoinResult) => {
    if (activatedRef.current) return
    if (!joined.admitted || joined.meeting.status !== 'ACTIVE') return
    activatedRef.current = true
    setIsWaitingRoom(false)
    setIceServers(joined.iceServers ?? [])
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true, video: true })
      localStreamRef.current = media
      setLocalStream(media)
      setMeeting(joined.meeting)
      setParticipants(joined.meeting.participants ?? [])
      const socket = getSocket() ?? connectSocket()
      if (!socket) throw new Error('Realtime connection is not available. Please sign in again.')
      socket.emit('meeting:join', { meetingId: id }, (ack: any) => {
        if (!ack?.ok) {
          activatedRef.current = false
          setMediaError(ack?.message || 'Could not join the live meeting.')
          return
        }
        setParticipants(ack.participants ?? [])
        for (const participant of ack.participants ?? []) {
          if (participant.userId !== currentUser?.id) createPeer(participant.userId, joined.iceServers)
        }
      })
      const messages = await apiRequest<any[]>(`/meetings/${id}/messages`)
      setChat(messages)
      setMediaError(null)
    } catch (error) {
      activatedRef.current = false
      setMediaError(error instanceof Error ? error.message : 'Could not connect to your camera or microphone.')
    }
  }, [createPeer, currentUser?.id, id])

  const requestJoin = useCallback(async () => {
    if (joiningRef.current || activatedRef.current) return
    joiningRef.current = true
    try {
      const result = await apiRequest<JoinResult>(`/meetings/${id}/join`, { method: 'POST' })
      setMeeting((current) => ({ ...current, ...result.meeting }))
      if (result.admitted && result.meeting.status === 'ACTIVE') {
        await activateMeeting(result)
      } else if (result.admitted && result.meeting.hostId === currentUser?.id) {
        setParticipants(result.meeting.participants ?? [])
      } else {
        setIsWaitingRoom(true)
      }
    } catch (error) {
      setMediaError(error instanceof Error ? error.message : 'Could not join this meeting.')
    } finally {
      joiningRef.current = false
    }
  }, [activateMeeting, currentUser?.id, id])

  useEffect(() => {
    void requestJoin()
    const timer = window.setInterval(() => setElapsed((value) => value + 1), 1000)
    return () => {
      window.clearInterval(timer)
      localStreamRef.current?.getTracks().forEach((track) => track.stop())
      peersRef.current.forEach((peer) => peer.close())
      peersRef.current.clear()
      pendingIceRef.current.clear()
      displayTrackRef.current?.stop()
    }
  }, [requestJoin])

  useEffect(() => {
    if (videoRef.current && localStream) videoRef.current.srcObject = localStream
  }, [localStream])

  useEffect(() => {
    if (!isWaitingRoom || isHost || activatedRef.current) return
    const timer = window.setInterval(() => void requestJoin(), 2500)
    return () => window.clearInterval(timer)
  }, [isHost, isWaitingRoom, requestJoin])

  const refreshWaitingRoom = useCallback(async () => {
    if (!isHost || !meeting) return
    try {
      setWaitingParticipants(await apiRequest<WaitingEntry[]>(`/meetings/${id}/waiting-room`))
    } catch (error) {
      pushToast(error instanceof Error ? error.message : 'Could not load waiting-room requests.', 'error')
    }
  }, [id, isHost, meeting, pushToast])

  useEffect(() => {
    if (!isHost || !meeting) return
    void refreshWaitingRoom()
    const timer = window.setInterval(() => void refreshWaitingRoom(), 3000)
    return () => window.clearInterval(timer)
  }, [isHost, meeting, refreshWaitingRoom])

  useEffect(() => {
    const socket = getSocket()
    if (!socket) return
    const onJoined = (payload: any) => {
      if (!payload?.participant || payload.participant.userId === currentUser?.id) return
      setParticipants((items) => [...items.filter((item) => item.userId !== payload.participant.userId), payload.participant])
      const peer = createPeer(payload.participant.userId)
      peer.createOffer().then((offer) => peer.setLocalDescription(offer)).then(() => {
        socket.emit('rtc:offer', { meetingId: id, targetUserId: payload.participant.userId, sdp: peer.localDescription })
      }).catch(() => pushToast('Could not establish a video connection.', 'error'))
    }
    const onLeft = (payload: any) => {
      if (!payload?.userId) return
      setParticipants((items) => items.filter((item) => item.userId !== payload.userId))
      peersRef.current.get(payload.userId)?.close()
      peersRef.current.delete(payload.userId)
      pendingIceRef.current.delete(payload.userId)
      remoteStreamsRef.current.delete(payload.userId)
      setRemoteTiles(Array.from(remoteStreamsRef.current.values()))
    }
    const onOffer = async (payload: any) => {
      if (!payload?.fromUserId) return
      try {
        const peer = createPeer(payload.fromUserId)
        await peer.setRemoteDescription(payload.sdp)
        const queuedCandidates = pendingIceRef.current.get(payload.fromUserId) ?? []
        pendingIceRef.current.delete(payload.fromUserId)
        for (const candidate of queuedCandidates) await peer.addIceCandidate(candidate)
        const answer = await peer.createAnswer()
        await peer.setLocalDescription(answer)
        socket.emit('rtc:answer', { meetingId: id, targetUserId: payload.fromUserId, sdp: peer.localDescription })
      } catch {
        setMediaError('Could not establish a connection with a participant.')
      }
    }
    const onAnswer = async (payload: any) => {
      if (!payload?.fromUserId) return
      try {
        const peer = peersRef.current.get(payload.fromUserId)
        if (!peer) return
        await peer.setRemoteDescription(payload.sdp)
        const queuedCandidates = pendingIceRef.current.get(payload.fromUserId) ?? []
        pendingIceRef.current.delete(payload.fromUserId)
        for (const candidate of queuedCandidates) await peer.addIceCandidate(candidate)
      } catch {
        setMediaError('Could not complete the participant connection.')
      }
    }
    const onIce = async (payload: any) => {
      if (!payload?.fromUserId || !payload?.candidate) return
      const peer = peersRef.current.get(payload.fromUserId)
      if (!peer || !peer.remoteDescription) {
        const queued = pendingIceRef.current.get(payload.fromUserId) ?? []
        queued.push(payload.candidate)
        pendingIceRef.current.set(payload.fromUserId, queued)
        return
      }
      try {
        await peer.addIceCandidate(payload.candidate)
      } catch {
        setMediaError('A network route to a participant could not be added.')
      }
    }
    const onChat = (message: ChatMessage) => setChat((items) => [...items, message])
    const onMediaState = (payload: { userId?: string; isAudioOn?: boolean; isVideoOn?: boolean }) => {
      if (!payload.userId) return
      setParticipants((items) => items.map((participant) => participant.userId === payload.userId
        ? { ...participant, ...(typeof payload.isAudioOn === 'boolean' ? { isAudioOn: payload.isAudioOn } : {}), ...(typeof payload.isVideoOn === 'boolean' ? { isVideoOn: payload.isVideoOn } : {}) }
        : participant))
    }
    const onEnded = () => {
      pushToast('The host ended this meeting.', 'info')
      navigate('/app/meetings', { replace: true })
    }
    socket.on('meeting:participant:joined', onJoined)
    socket.on('meeting:participant:left', onLeft)
    socket.on('rtc:offer', onOffer)
    socket.on('rtc:answer', onAnswer)
    socket.on('rtc:ice-candidate', onIce)
    socket.on('meeting-chat:new', onChat)
    socket.on('participant:media-state', onMediaState)
    socket.on('meeting:ended', onEnded)
    return () => {
      socket.off('meeting:participant:joined', onJoined)
      socket.off('meeting:participant:left', onLeft)
      socket.off('rtc:offer', onOffer)
      socket.off('rtc:answer', onAnswer)
      socket.off('rtc:ice-candidate', onIce)
      socket.off('meeting-chat:new', onChat)
      socket.off('participant:media-state', onMediaState)
      socket.off('meeting:ended', onEnded)
    }
  }, [createPeer, currentUser?.id, id, meeting?.status, navigate, pushToast])

  const startMeeting = async () => {
    if (startingMeeting) return
    setStartingMeeting(true)
    try {
      await apiRequest(`/meetings/${id}/start`, { method: 'POST' })
      await requestJoin()
    } catch (error) {
      pushToast(error instanceof Error ? error.message : 'Could not start meeting.', 'error')
    } finally {
      setStartingMeeting(false)
    }
  }
  const admitParticipant = async (participantId: string) => {
    try {
      await apiRequest(`/meetings/${id}/participants/${participantId}/admit`, { method: 'POST' })
      await refreshWaitingRoom()
    } catch (error) {
      pushToast(error instanceof Error ? error.message : 'Could not admit participant.', 'error')
    }
  }
  const admitAll = async () => {
    try {
      await apiRequest(`/meetings/${id}/waiting-room/admit-all`, { method: 'POST' })
      await refreshWaitingRoom()
    } catch (error) {
      pushToast(error instanceof Error ? error.message : 'Could not admit participants.', 'error')
    }
  }
  const toggleMic = () => {
    localStreamRef.current?.getAudioTracks().forEach((track) => { track.enabled = !mic })
    getSocket()?.emit('participant:media-state', { meetingId: id, isAudioOn: !mic })
    setMic((value) => !value)
  }
  const toggleCamera = async () => {
    const stream = localStreamRef.current
    if (!stream) return
    if (camera) {
      const tracks = stream.getVideoTracks()
      let senderUpdateFailed = false
      if (!sharing) {
        const updates = await Promise.allSettled(Array.from(peersRef.current.values()).map(async (peer) => {
          const sender = getVideoSender(peer)
          if (sender) await sender.replaceTrack(null)
        }))
        senderUpdateFailed = updates.some((result) => result.status === 'rejected')
      }
      tracks.forEach((track) => {
        stream.removeTrack(track)
        track.stop()
      })
      setLocalStream(new MediaStream(stream.getTracks()))
      setCamera(false)
      getSocket()?.emit('participant:media-state', { meetingId: id, isVideoOn: false })
      if (senderUpdateFailed) setMediaError('Your camera is off, but one participant connection did not update. Rejoin if they still see video.')
      return
    }

    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: true })
      const track = media.getVideoTracks()[0]
      if (!track) throw new Error('No camera track is available.')
      stream.getVideoTracks().forEach((oldTrack) => {
        stream.removeTrack(oldTrack)
        oldTrack.stop()
      })
      stream.addTrack(track)
      let senderUpdateFailed = false
      if (!sharing) {
        const updates = await Promise.allSettled(Array.from(peersRef.current.values()).map(async (peer) => {
          const sender = getVideoSender(peer)
          if (sender) await sender.replaceTrack(track)
          else peer.addTrack(track, stream)
        }))
        senderUpdateFailed = updates.some((result) => result.status === 'rejected')
      }
      setLocalStream(new MediaStream(stream.getTracks()))
      setCamera(true)
      getSocket()?.emit('participant:media-state', { meetingId: id, isVideoOn: true })
      setMediaError(senderUpdateFailed ? 'Camera is on, but video did not update for every participant.' : null)
    } catch (error) {
      pushToast(error instanceof Error ? error.message : 'Could not turn on the camera.', 'error')
    }
  }
  const shareScreen = async () => {
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true })
      displayTrackRef.current = display.getVideoTracks()[0]
      for (const peer of peersRef.current.values()) {
        const sender = getVideoSender(peer)
        if (sender) await sender.replaceTrack(displayTrackRef.current)
      }
      displayTrackRef.current.onended = () => stopScreenShare()
      getSocket()?.emit('screen:start', { meetingId: id })
      setSharing(true)
    } catch {
      pushToast('Screen sharing was cancelled or unavailable.', 'info')
    }
  }
  const stopScreenShare = () => {
    displayTrackRef.current?.stop()
    const cameraTrack = localStreamRef.current?.getVideoTracks().find((track) => track.readyState === 'live') ?? null
    for (const peer of peersRef.current.values()) {
      const sender = getVideoSender(peer)
      if (sender) void sender.replaceTrack(cameraTrack ?? null)
    }
    displayTrackRef.current = null
    getSocket()?.emit('screen:stop', { meetingId: id })
    setSharing(false)
  }
  const sendChat = () => {
    const content = chatText.trim()
    if (!content) return
    getSocket()?.emit('meeting-chat:send', { meetingId: id, content }, (ack: any) => {
      if (!ack?.ok) pushToast(ack?.message || 'Could not send message.', 'error')
    })
    setChatText('')
  }
  const leave = async () => {
    getSocket()?.emit('meeting:leave', { meetingId: id })
    try { await apiRequest(`/meetings/${id}/leave`, { method: 'POST' }) } catch { /* Continue local cleanup when the network is unavailable. */ }
    localStreamRef.current?.getTracks().forEach((track) => track.stop())
    peersRef.current.forEach((peer) => peer.close())
    navigate('/app/meetings')
  }
  const endMeeting = async () => {
    if (!window.confirm('End this meeting for everyone?')) return
    try {
      await apiRequest(`/meetings/${id}/end`, { method: 'POST' })
      getSocket()?.emit('meeting:ended', { meetingId: id })
      navigate('/app/meetings')
    } catch (error) {
      pushToast(error instanceof Error ? error.message : 'Could not end meeting.', 'error')
    }
  }
  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(meeting?.shareUrl || `${window.location.origin}/meeting/${id}`)
      pushToast('Invitation link copied.')
    } catch {
      pushToast('Could not copy invitation link.', 'error')
    }
  }
  const attachRemoteVideo = (userId: string, element: HTMLVideoElement | null) => {
    if (!element) {
      remoteVideoRefs.current.delete(userId)
      return
    }
    remoteVideoRefs.current.set(userId, element)
    const stream = remoteStreamsRef.current.get(userId)?.stream
    if (!stream) return
    if (element.srcObject !== stream) element.srcObject = stream
    void element.play().then(() => setAudioPlaybackBlocked(false)).catch(() => setAudioPlaybackBlocked(true))
  }
  const enableRemoteAudio = async () => {
    const results = await Promise.all(Array.from(remoteVideoRefs.current.values()).map(async (element) => {
      try {
        await element.play()
        return true
      } catch {
        return false
      }
    }))
    setAudioPlaybackBlocked(results.some((result) => !result))
  }
  const time = `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`
  const remoteParticipants = participants.filter((participant) => participant.userId !== currentUser?.id)
  const tileCount = Math.min(remoteParticipants.length + 1, 6)

  if (mediaError && (!meeting || (!activatedRef.current && !isWaitingRoom))) return <div className="meeting-room"><div className="meeting-side-panel"><h3>Unable to join meeting</h3><p>{mediaError}</p><button className="meeting-back" onClick={() => navigate('/app/meetings')}>Back to meetings</button></div></div>
  if (!meeting) return <div className="meeting-room meeting-access-check"><RingLoader label="Checking meeting access"/></div>
  if (isWaitingRoom || (isHost && meeting.status !== 'ACTIVE')) {
    return <div className="meeting-room">
      <header className="meeting-topbar"><button className="meeting-back" onClick={() => navigate('/app/meetings')}><ArrowLeft size={17}/><span>Back</span></button><div className="meeting-room-title"><b>{meeting.title}</b><span>{meeting.meetingCode}</span></div></header>
      <main className="meeting-waiting-screen">
        <section className="meeting-waiting-card">
          <div className="meeting-waiting-emblem">{isHost ? <Users size={25}/> : <RingLoader size={38}/>}</div>
          <span className="meeting-waiting-label">{isHost ? 'HOST CONTROL' : 'WAITING ROOM'}</span>
          <h2>{isHost ? 'Your meeting is ready to start' : meeting.status === 'CREATED' ? 'Waiting for the host to start' : 'Waiting for host approval'}</h2>
          <p>{isHost ? 'You are the host. Start the meeting when you are ready; participants will remain in the waiting room until you allow them in.' : 'You’re in the waiting room. The meeting will open automatically once the host starts the room and grants access.'}</p>
          {!isHost && <div className="meeting-waiting-id"><span>Meeting ID</span><strong>{meeting.meetingCode}</strong><button className="meeting-top-btn" onClick={copyInvite}><Copy size={15}/> Copy invite</button></div>}
          {isHost && <div className="meeting-waiting-actions">
            <button className="leave-call" disabled={startingMeeting} onClick={startMeeting}>{startingMeeting ? <RingLoader size={17} label="Starting"/> : <><Play size={17}/><span>Start meeting</span></>}</button>
            <button className="meeting-top-btn" onClick={copyInvite}><Copy size={16}/> Copy invite</button>
          </div>}
          {isHost && <section className="meeting-waiting-list">
            <div className="meeting-waiting-list-heading"><h3>Waiting room</h3><span>{waitingParticipants.length}</span></div>
            {waitingParticipants.length === 0 ? <p className="text-muted">No one is waiting yet. Share the invite so participants can request access.</p> : waitingParticipants.map((entry) => <div className="participant-row" key={entry.userId}><span className="avatar">{entry.user.name.split(' ').map((part) => part[0]).join('').slice(0, 2)}</span><b>{entry.user.name}</b><span className="grow"/><span className="waiting-status">Waiting</span></div>)}
          </section>}
        </section>
      </main>
      {mediaError && <div className="media-warning">{mediaError}</div>}
    </div>
  }

  return <div className="meeting-room">
    <header className="meeting-topbar">
      <button className="meeting-back" onClick={leave}><ArrowLeft size={17}/><span>Leave room</span></button>
      <div className="meeting-room-title"><b>{meeting.title}</b><span><PulseDot/> {id} · {time}</span></div>
      <div className="meeting-top-actions"><button className="meeting-top-btn" onClick={copyInvite}><Copy size={16}/> Copy invite</button><button className="meeting-top-btn" onClick={() => setPanel(panel === 'people' ? null : 'people')}><Users size={17}/> {participants.length}</button></div>
    </header>
    {audioPlaybackBlocked && <button className="meeting-audio-prompt" onClick={enableRemoteAudio}>Click to enable participant audio</button>}
    <div className={`meeting-stage ${panel ? 'with-panel' : ''}`}>
      <div className={`video-grid tiles-${tileCount}`}>
        <div className="video-tile self-tile"><video ref={videoRef} autoPlay muted playsInline className={camera ? 'local-video' : 'hidden'}/>{!camera && <div className="camera-off"><span className="participant-avatar-placeholder">{(currentUser?.name ?? 'You').split(' ').map((part) => part[0]).join('').slice(0, 2)}</span><b>{currentUser?.name ?? 'You'}</b><small>Camera is off</small></div>}<div className="video-person"><span>{currentUser?.name ?? 'You'} (You)</span><span className="tile-status">{mic ? <Mic size={13}/> : <MicOff size={13}/>}</span></div></div>
        {remoteParticipants.map((participant) => {
          const stream = remoteTiles.find((tile) => tile.userId === participant.userId)?.stream
          const hasRemoteVideo = Boolean(participant.isVideoOn && stream?.getVideoTracks().some((track) => track.readyState === 'live'))
          const initials = participant.user.name.split(' ').map((part) => part[0]).join('').slice(0, 2)
          return <div className="video-tile participant-tile" key={participant.userId}>
            {stream && <video autoPlay playsInline className={`remote-video ${hasRemoteVideo ? '' : 'remote-video-hidden'}`} ref={(element) => attachRemoteVideo(participant.userId, element)} />}
            {!hasRemoteVideo && <div className="remote-placeholder"><span>{initials}</span><b>{participant.user.name}</b><small>{participant.isVideoOn ? 'Connecting video…' : 'Camera is off'}</small></div>}
            <div className="video-person"><span>{participant.user.name}{participant.role === 'HOST' ? ' · Host' : ''}</span><span className="tile-status">{participant.isAudioOn ? <Mic size={13}/> : <MicOff size={13}/>}</span></div>
          </div>
        })}
      </div>
      {panel && <aside className={`meeting-side-panel ${panel === 'chat' ? 'meeting-chat-panel' : ''}`}><div className="panel-heading"><h3>{panel === 'people' ? 'People in this room' : 'Meeting chat'}</h3><button className="icon-btn" onClick={() => setPanel(null)}><X/></button></div>
        {panel === 'people' ? <>
          {participants.map((participant) => <div className="participant-row" key={participant.userId}><span className="avatar">{participant.user.name.split(' ').map((part) => part[0]).join('').slice(0, 2)}</span><b>{participant.user.name}{participant.role === 'HOST' ? ' (Host)' : ''}</b><span className="grow"/>{participant.isAudioOn ? <Mic size={15}/> : <MicOff size={15}/>}</div>)}
          {isHost && <section className="waiting-list"><div className="panel-heading"><h3>Waiting room · {waitingParticipants.length}</h3><button disabled={waitingParticipants.length === 0} onClick={admitAll}>Allow all</button></div>
            {waitingParticipants.map((entry) => <div className="participant-row" key={entry.userId}><b>{entry.user.name}</b><span className="grow"/><button onClick={() => admitParticipant(entry.userId)}>Allow</button></div>)}
          </section>}
        </> : <div className="meeting-chat-preview">
          <div className="meeting-chat-list" ref={chatMessagesRef} role="log" aria-live="polite">
            {chat.length === 0 ? <div className="meeting-chat-empty"><MessageSquare size={22}/><b>No messages yet</b><span>Send a message to everyone in the meeting.</span></div> : chat.map((message) => <div className={`meeting-chat-message ${message.senderId === currentUser?.id ? 'own' : ''}`} key={message.id}><b>{message.sender?.name ?? 'Participant'}</b><p>{message.content}</p><time>{new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></div>)}
          </div>
          <div className="meeting-chat-composer"><input value={chatText} onChange={(event) => setChatText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') sendChat() }} placeholder="Message everyone..." aria-label="Meeting message"/><button onClick={sendChat} disabled={!chatText.trim()} aria-label="Send message"><Send size={16}/></button></div>
        </div>}
      </aside>}
    </div>
    <footer className="meeting-controls"><div className="meeting-control-left"><span className="meeting-live-dot"/><span>Meeting is live</span></div><div className="meeting-control-center">
      <button className={`control-btn ${!mic ? 'control-off' : ''}`} onClick={toggleMic}>{mic ? <Mic/> : <MicOff/>}<small>{mic ? 'Mute' : 'Unmute'}</small></button>
      <button className={`control-btn ${!camera ? 'control-off' : ''}`} onClick={toggleCamera}>{camera ? <Camera/> : <CameraOff/>}<small>{camera ? 'Stop video' : 'Start video'}</small></button>
      <button className={`control-btn ${sharing ? 'control-sharing' : ''}`} onClick={sharing ? stopScreenShare : shareScreen}><MonitorUp/><small>{sharing ? 'Stop sharing' : 'Share screen'}</small></button>
      <button className="control-btn" onClick={() => setPanel(panel === 'people' ? null : 'people')}><Users/><small>People</small></button>
      <button className="control-btn" onClick={() => setPanel(panel === 'chat' ? null : 'chat')}><MessageSquare/><small>Chat</small></button>
    </div>{isHost ? <button className="leave-call" onClick={endMeeting}><PhoneOff size={18}/><span>End</span></button> : <button className="leave-call" onClick={leave}><PhoneOff size={18}/><span>Leave</span></button>}</footer>
    {mediaError && <div className="media-warning">{mediaError}</div>}
  </div>
}
