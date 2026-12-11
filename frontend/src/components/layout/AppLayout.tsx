import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  Bell,
  ChevronDown,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  PencilRuler,
  Settings,
  Users,
  Video,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { useToast } from '../ui/Toast'
import { apiRequest } from '../../services/api'
import { disconnectSocket } from '../../services/socket'

const links = [
  { to: '/app', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/app/meetings', label: 'Meetings', icon: Video },
  { to: '/app/chats', label: 'Messages', icon: MessageCircle },
  { to: '/app/contacts', label: 'Contacts', icon: Users },
  { to: '/app/files', label: 'Shared files', icon: FileText },
  { to: '/app/whiteboard', label: 'Whiteboard', icon: PencilRuler },
  { to: '/app/settings', label: 'Settings', icon: Settings },
]

export default function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const { user, clearAuth } = useAppStore()
  const navigate = useNavigate()
  const toast = useToast()

  const logout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST', skipAuthRefresh: true })
    } catch {
      // Clear local session regardless of server response
    } finally {
      disconnectSocket()
      clearAuth()
      navigate('/login')
      toast.push('You have been signed out.', 'info')
    }
  }

  const avatarContent = user?.avatar ? (
    <img src={user.avatar} alt={user.name} className="w-full h-full object-cover rounded-full" />
  ) : (
    (user?.name || 'M').slice(0, 1).toUpperCase()
  )

  const sidebar = (
    <aside className="sidebar">
      <NavLink to="/app" className="brand">
        <span className="brand-mark">M</span>
        <span>
          MEETLY<span className="brand-dot">.</span>
        </span>
      </NavLink>
      <div className="nav-label">WORKSPACE</div>
      <nav className="nav-list">
        {links.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
          >
            <Icon size={18} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <div className="help-card">
          <div className="help-icon">✳</div>
          <strong>Make space for ideas.</strong>
          <p>Bring your team together, wherever they are.</p>
        </div>
        <button className="profile-mini" onClick={() => navigate('/app/profile')}>
          <span className="avatar overflow-hidden">{avatarContent}</span>
          <span className="profile-mini-text">
            <b>{user?.name || 'Member'}</b>
            <small>{user?.email || ''}</small>
          </span>
          <ChevronDown size={15} />
        </button>
      </div>
    </aside>
  )

  return (
    <div className="app-shell">
      {mobileOpen && <div className="mobile-scrim" onClick={() => setMobileOpen(false)} />}
      <div className={`sidebar-wrap ${mobileOpen ? 'open' : ''}`}>{sidebar}</div>
      <main className="app-main">
        <header className="topbar">
          <button
            className="icon-btn mobile-menu"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Toggle navigation"
          >
            {mobileOpen ? <X /> : <Menu />}
          </button>
          <div className="breadcrumb">
            Workspace <span>/</span> <b>Meetly</b>
          </div>
          <div className="topbar-actions">
            <button
              className="icon-btn"
              aria-label="Notifications"
              onClick={() => toast.push('You are all caught up.', 'info')}
            >
              <Bell size={18} />
              <i className="notification-dot" />
            </button>
            <button className="top-user" onClick={() => navigate('/app/profile')}>
              <span className="avatar avatar-small overflow-hidden">{avatarContent}</span>
              <span>{user?.name?.split(' ')[0] || 'Account'}</span>
            </button>
            <button className="icon-btn" onClick={logout} aria-label="Sign out" title="Sign out">
              <LogOut size={17} />
            </button>
          </div>
        </header>
        <div className="page-content">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
