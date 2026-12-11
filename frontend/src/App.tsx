import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { useEffect } from 'react'
import Landing from './pages/Landing'
import Auth from './pages/Auth'
import Dashboard from './pages/Dashboard'
import Meetings from './pages/Meetings'
import Chat from './pages/Chat'
import Contacts from './pages/Contacts'
import Files from './pages/Files'
import Whiteboard from './pages/Whiteboard'
import MeetingRoom from './pages/MeetingRoom'
import Settings from './pages/Settings'
import Profile from './pages/Profile'
import AppLayout from './components/layout/AppLayout'
import { ToastViewport } from './components/ui/Toast'
import { FullScreenLoader } from './components/ui/Loaders'
import { useAppStore } from './store/useAppStore'
import { isDemoMode, refreshAccessToken } from './services/api'
import { connectSocket, disconnectSocket } from './services/socket'

function Guard({ children }: { children: React.ReactNode }) {
  const user = useAppStore((s) => s.user)
  const authReady = useAppStore((s) => s.authReady)
  const location = useLocation()

  if (!authReady && !isDemoMode) {
    return <FullScreenLoader label="Preparing your workspace" />
  }

  if (user || isDemoMode) {
    return <>{children}</>
  }

  return (
    <Navigate
      to="/login"
      replace
      state={{ from: `${location.pathname}${location.search}` }}
    />
  )
}

function AnimatedOutlet({ children }: { children: React.ReactNode }) {
  const location = useLocation()
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0, y: 7 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -5 }}
        transition={{ duration: 0.16 }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  )
}

export default function App() {
  const accessToken = useAppStore((s) => s.accessToken)
  const setAuthReady = useAppStore((s) => s.setAuthReady)

  useEffect(() => {
    let mounted = true
    if (isDemoMode) {
      setAuthReady(true)
      return
    }
    refreshAccessToken().finally(() => {
      if (mounted) setAuthReady(true)
    })
    return () => {
      mounted = false
    }
  }, [setAuthReady])

  useEffect(() => {
    if (accessToken) {
      connectSocket(accessToken)
    } else {
      disconnectSocket()
    }
  }, [accessToken])

  return (
    <>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Auth mode="login" />} />
        <Route path="/register" element={<Auth mode="register" />} />
        <Route path="/verify-email" element={<Auth mode="verify" />} />
        <Route path="/forgot-password" element={<Auth mode="forgot" />} />
        <Route path="/reset-password" element={<Auth mode="reset" />} />
        <Route
          path="/meeting/:id"
          element={
            <Guard>
              <MeetingRoom />
            </Guard>
          }
        />
        <Route
          path="/app"
          element={
            <Guard>
              <AppLayout />
            </Guard>
          }
        >
          <Route index element={<AnimatedOutlet><Dashboard /></AnimatedOutlet>} />
          <Route path="meetings" element={<AnimatedOutlet><Meetings /></AnimatedOutlet>} />
          <Route path="chats" element={<AnimatedOutlet><Chat /></AnimatedOutlet>} />
          <Route path="chats/:userId" element={<AnimatedOutlet><Chat /></AnimatedOutlet>} />
          <Route path="contacts" element={<AnimatedOutlet><Contacts /></AnimatedOutlet>} />
          <Route path="files" element={<AnimatedOutlet><Files /></AnimatedOutlet>} />
          <Route path="whiteboard" element={<AnimatedOutlet><Whiteboard /></AnimatedOutlet>} />
          <Route path="meeting/:id" element={<MeetingRoom />} />
          <Route path="settings" element={<AnimatedOutlet><Settings /></AnimatedOutlet>} />
          <Route path="profile" element={<AnimatedOutlet><Profile /></AnimatedOutlet>} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <ToastViewport />
    </>
  )
}
