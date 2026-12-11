import { LoaderCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

export function Spinner({ size = 20 }: { size?: number }) { return <LoaderCircle size={size} className="spin text-lavender" aria-label="Loading"/> }
export function RingLoader({ size = 32, label }: { size?: number; label?: string }) {
  return <span className="ring-loader" role="status" aria-label={label || 'Loading'}>
    <span className="ring-loader-circle" style={{ width: size, height: size }} />
    {label && <span>{label}</span>}
  </span>
}
export function Skeleton({ className = '' }: { className?: string }) { return <div className={`skeleton ${className}`} aria-hidden="true"/> }
export function SkeletonRows({ count = 4 }: { count?: number }) { return <div className="stack-md">{Array.from({ length: count }, (_, i) => <div className="skeleton-row" key={i}><Skeleton className="avatar-skeleton"/><div className="grow stack-sm"><Skeleton className="line w-60"/><Skeleton className="line w-35"/></div></div>)}</div> }
export function ProgressBar({ value }: { value: number }) { return <div className="progress-track"><div className="progress-fill" style={{ width: `${Math.min(100, Math.max(0, value))}%` }}/></div> }
export function PulseDot({ color = 'green' }: { color?: 'green'|'yellow'|'lavender' }) { return <span className={`pulse-dot ${color}`}/> }
export function ButtonLoader({ children = 'Please wait...' }: { children?: ReactNode }) { return <span className="inline-flex items-center gap-2"><Spinner size={16}/>{children}</span> }
export function FullScreenLoader({ label = 'Preparing your workspace' }: { label?: string }) { return <div className="fullscreen-loader"><div className="brand-mark">M</div><div className="font-display text-xl font-bold tracking-widest">MEETLY</div><Spinner size={28}/><p className="text-muted">{label}</p></div> }
export function TopRefreshLoader({ pulling, busy }: { pulling: boolean; busy: boolean }) {
  if (!pulling && !busy) return null
  return <div className="refresh-indicator" role="status">
    <Spinner size={17}/>{busy ? 'Refreshing…' : 'Release to refresh'}
  </div>
}
export function PullToRefresh({ onRefresh, children }: { onRefresh: () => Promise<void>; children: ReactNode }) {
  const start = useRef<number | null>(null); const [pulling, setPulling] = useState(false); const [busy, setBusy] = useState(false)
  return <div onTouchStart={e => { if (window.scrollY === 0) start.current = e.touches[0].clientY }} onTouchMove={e => { if (start.current !== null && e.touches[0].clientY - start.current > 55) setPulling(true) }} onTouchEnd={async () => {
    try {
      if (pulling && !busy) {
        setBusy(true)
        await onRefresh()
      }
    } finally {
      setBusy(false)
      start.current = null
      setPulling(false)
    }
  }}>
    <TopRefreshLoader pulling={pulling} busy={busy}/>{children}
  </div>
}
export function InfiniteScroll({ hasMore, loading, onLoadMore, children, direction = 'bottom', enabled = true }: { hasMore: boolean; loading: boolean; onLoadMore: () => void; children: ReactNode; direction?: 'top' | 'bottom'; enabled?: boolean }) {
  const sentinel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!enabled || !hasMore || loading || !sentinel.current) return
    const root = sentinel.current.parentElement
    const rootMargin = direction === 'top' ? '160px 0px 0px 0px' : '0px 0px 160px 0px'
    const observer = new IntersectionObserver(entries => { if (entries[0].isIntersecting) onLoadMore() }, { root, rootMargin })
    observer.observe(sentinel.current); return () => observer.disconnect()
  }, [direction, enabled, hasMore, loading, onLoadMore])
  const marker = <div ref={sentinel} className={`infinite-sentinel ${direction === 'top' ? 'infinite-sentinel-top' : ''}`} role="status">{loading ? <RingLoader size={20} label="Loading more"/> : hasMore ? <span className="text-xs text-muted">Scroll for more</span> : <span className="text-xs text-muted">You're all caught up</span>}</div>
  return <>{direction === 'top' && marker}{children}{direction === 'bottom' && marker}</>
}
