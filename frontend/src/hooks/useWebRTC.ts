import { useCallback, useEffect, useRef, useState } from 'react'

type UseWebRTCOptions = { onTrack?: (stream: MediaStream) => void }
export function useWebRTC({ onTrack }: UseWebRTCOptions = {}) {
  const localStream = useRef<MediaStream | null>(null)
  const peer = useRef<RTCPeerConnection | null>(null)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [error, setError] = useState<string | null>(null)

  const startMedia = useCallback(async () => {
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true, video: true })
      localStream.current = media
      setStream(media)
      setError(null)
      return media
    } catch {
      setError('Camera or microphone permission was denied or unavailable.')
      return null
    }
  }, [])

  const createPeer = useCallback((iceServers: RTCIceServer[]) => {
    const connection = new RTCPeerConnection({ iceServers })
    if (localStream.current) localStream.current.getTracks().forEach(track => connection.addTrack(track, localStream.current!))
    connection.ontrack = (event) => onTrack?.(event.streams[0])
    peer.current = connection
    return connection
  }, [onTrack])

  const stopMedia = useCallback(() => {
    localStream.current?.getTracks().forEach(track => track.stop())
    localStream.current = null
    peer.current?.close()
    peer.current = null
    setStream(null)
  }, [])

  useEffect(() => () => {
    localStream.current?.getTracks().forEach(track => track.stop())
    peer.current?.close()
  }, [])

  return { stream, error, startMedia, createPeer, stopMedia, peer }
}
