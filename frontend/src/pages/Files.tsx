import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, File, FileImage, FileText, Search, Upload } from 'lucide-react'
import PageHeader from '../components/ui/PageHeader'
import Button from '../components/ui/Button'
import { ProgressBar, PullToRefresh, RingLoader, SkeletonRows } from '../components/ui/Loaders'
import { useToast } from '../components/ui/Toast'
import { apiRequest, apiUpload, getApiBaseUrl } from '../services/api'
import { useAppStore } from '../store/useAppStore'
import type { UploadedFileItem } from '../types'

export default function Files() {
  const [items, setItems] = useState<UploadedFileItem[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [uploading, setUploading] = useState(false)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const pushToast = useToast((state) => state.push)

  const loadFiles = useCallback(async () => {
    setLoading(true)
    try {
      const list = await apiRequest<UploadedFileItem[]>('/uploads')
      setItems(list)
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to load files.', 'error')
    } finally {
      setLoading(false)
    }
  }, [pushToast])

  useEffect(() => {
    loadFiles()
  }, [loadFiles])

  const upload = async (file?: File) => {
    if (!file) return
    setUploading(true)
    setProgress(0)
    try {
      const formData = new FormData()
      formData.append('file', file)
      const created = await apiUpload<UploadedFileItem>('/uploads', formData, setProgress)
      setItems((prev) => [created, ...prev])
      pushToast(`${file.name} uploaded to shared files.`)
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Upload failed.', 'error')
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const downloadFile = async (file: UploadedFileItem) => {
    setDownloadingId(file.id)
    try {
      if (file.url.startsWith('http://') || file.url.startsWith('https://')) {
        window.open(file.url, '_blank', 'noopener,noreferrer')
        return
      }
      const token = useAppStore.getState().accessToken
      const apiBase = getApiBaseUrl()
      const targetUrl = file.url.startsWith('/api')
        ? `${apiBase.replace(/\/api$/, '')}${file.url}`
        : `${apiBase}/uploads/${file.id}/download`

      const res = await fetch(targetUrl, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
      if (!res.ok) throw new Error('Download failed')
      const blob = await res.blob()
      const objectUrl = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = objectUrl
      a.download = file.name
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(objectUrl)
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to download file.', 'error')
    } finally {
      setDownloadingId(null)
    }
  }

  const visible = items.filter((f) => f.name.toLowerCase().includes(query.toLowerCase()))

  return (
    <PullToRefresh onRefresh={loadFiles}>
    <>
      <PageHeader
        eyebrow="YOUR SHARED SPACE"
        title="Files"
        description="Everything your team has put on the table."
        action={
          <>
            <input
              ref={inputRef}
              type="file"
              hidden
              onChange={(e) => upload(e.target.files?.[0])}
            />
            <Button onClick={() => inputRef.current?.click()} loading={uploading}>
              <Upload size={17} /> Upload file
            </Button>
          </>
        }
      />
      <div className="file-toolbar">
        <div className="search-box">
          <Search size={16} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search files"
          />
        </div>
        <span className="text-xs text-muted">{items.length} files</span>
      </div>

      {uploading && (
        <div className="upload-progress panel">
          <div className="flex-between">
            <b>Uploading file...</b>
            <span>{progress}%</span>
          </div>
          <ProgressBar value={progress} />
        </div>
      )}

      <section className="panel file-panel">
        <div className="file-table-head">
          <span>NAME</span>
          <span>SHARED BY</span>
          <span>DATE ADDED</span>
          <span>SIZE</span>
          <span />
        </div>
        {loading ? (
          <div style={{ padding: 16 }}>
            <SkeletonRows count={4} />
          </div>
        ) : (
          <>
            {visible.map((f) => (
              <div className="file-row" key={f.id}>
                <span className="file-name">
                  <span className={`file-icon ${f.type === 'Image' ? 'image' : ''}`}>
                    {f.type === 'Image' ? (
                      <FileImage />
                    ) : f.type === 'PDF' ? (
                      <FileText />
                    ) : (
                      <File />
                    )}
                  </span>
                  <span>
                    <b>{f.name}</b>
                    <small>{f.type}</small>
                  </span>
                </span>
                <span>{f.owner}</span>
                <span>{f.date}</span>
                <span>{f.size}</span>
                <button
                  className="icon-btn"
                  disabled={downloadingId === f.id}
                  onClick={() => downloadFile(f)}
                  aria-label="Download file"
                >
                  {downloadingId === f.id ? <RingLoader size={16}/> : <Download size={17} />}
                </button>
              </div>
            ))}
            {visible.length === 0 && (
              <div className="empty-state">
                <FileText />
                <b>No files found</b>
                <p>
                  {query
                    ? 'Try a different search.'
                    : 'Upload a file or share attachments in chat to see them here.'}
                </p>
              </div>
            )}
          </>
        )}
      </section>
    </>
    </PullToRefresh>
  )
}
