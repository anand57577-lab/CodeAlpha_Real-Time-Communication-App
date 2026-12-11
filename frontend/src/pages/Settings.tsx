import { useEffect, useState } from 'react'
import { Bell, Camera, ChevronRight, Lock, Moon, Shield, User as UserIcon, Volume2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import PageHeader from '../components/ui/PageHeader'
import Button from '../components/ui/Button'
import { useToast } from '../components/ui/Toast'
import { useAppStore } from '../store/useAppStore'
import { apiRequest } from '../services/api'
import type { User, UserPreferences } from '../types'

const sections = [
  { icon: UserIcon, title: 'Personal information', desc: 'Your name, email and profile photo' },
  { icon: Lock, title: 'Account security', desc: 'Password and active sessions' },
  { icon: Bell, title: 'Notifications', desc: 'Choose what you want to hear about' },
  { icon: Camera, title: 'Audio & video', desc: 'Camera, microphone and speaker preferences' },
  { icon: Moon, title: 'Appearance', desc: 'Make Meetly feel like your space' },
  { icon: Shield, title: 'Privacy', desc: 'Your visibility and account controls' },
]

export default function Settings() {
  const [active, setActive] = useState('Appearance')
  const { user, setUser } = useAppStore()
  const [prefs, setPrefs] = useState<UserPreferences>({
    darkMeetingMode: user?.preferences?.darkMeetingMode ?? false,
    notifyMessages: user?.preferences?.notifyMessages ?? true,
    notifyMeetings: user?.preferences?.notifyMeetings ?? true,
    notifyContacts: user?.preferences?.notifyContacts ?? true,
    preferredCameraId: user?.preferences?.preferredCameraId ?? null,
    preferredMicId: user?.preferences?.preferredMicId ?? null,
  })
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [saving, setSaving] = useState(false)
  const toast = useToast()
  const navigate = useNavigate()

  useEffect(() => {
    if (user?.preferences) {
      setPrefs(user.preferences)
    }
  }, [user])

  useEffect(() => {
    if (active === 'Audio & video' && navigator.mediaDevices?.enumerateDevices) {
      navigator.mediaDevices
        .enumerateDevices()
        .then(setDevices)
        .catch(() => {})
    }
  }, [active])

  const savePreferences = async (next: UserPreferences) => {
    setPrefs(next)
    setSaving(true)
    try {
      const updated = await apiRequest<User>('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ preferences: next }),
      })
      setUser(updated)
      toast.push('Preferences saved.')
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Failed to save settings.', 'error')
    } finally {
      setSaving(false)
    }
  }

  const cameras = devices.filter((d) => d.kind === 'videoinput')
  const mics = devices.filter((d) => d.kind === 'audioinput')

  return (
    <>
      <PageHeader
        eyebrow="MAKE IT YOURS"
        title="Settings"
        description="The little details that make this space feel right."
      />
      <div className="settings-layout">
        <aside className="settings-nav">
          {sections.map((s) => (
            <button
              key={s.title}
              className={active === s.title ? 'settings-active' : ''}
              onClick={() => setActive(s.title)}
            >
              <s.icon size={18} />
              <span>{s.title}</span>
              <ChevronRight size={15} />
            </button>
          ))}
        </aside>
        <section className="panel settings-panel">
          <span className="eyebrow">PREFERENCES</span>
          <h3>{active}</h3>
          <p className="text-muted text-sm">
            {sections.find((s) => s.title === active)?.desc}
          </p>

          {active === 'Appearance' ? (
            <div className="setting-row">
              <div>
                <b>Dark meeting workspace</b>
                <small>Use a darker surface in your meeting rooms.</small>
              </div>
              <button
                className={`toggle ${prefs.darkMeetingMode ? 'on' : ''}`}
                disabled={saving}
                onClick={() =>
                  savePreferences({ ...prefs, darkMeetingMode: !prefs.darkMeetingMode })
                }
                aria-label="Toggle dark meeting workspace"
              >
                <i />
              </button>
            </div>
          ) : active === 'Notifications' ? (
            <>
              <div className="setting-row">
                <div>
                  <b>New messages</b>
                  <small>Receive updates for new direct and group messages.</small>
                </div>
                <button
                  className={`toggle ${prefs.notifyMessages ? 'on' : ''}`}
                  disabled={saving}
                  onClick={() =>
                    savePreferences({ ...prefs, notifyMessages: !prefs.notifyMessages })
                  }
                >
                  <i />
                </button>
              </div>
              <div className="setting-row">
                <div>
                  <b>Meeting reminders</b>
                  <small>Receive updates when meetings start or participants wait.</small>
                </div>
                <button
                  className={`toggle ${prefs.notifyMeetings ? 'on' : ''}`}
                  disabled={saving}
                  onClick={() =>
                    savePreferences({ ...prefs, notifyMeetings: !prefs.notifyMeetings })
                  }
                >
                  <i />
                </button>
              </div>
              <div className="setting-row">
                <div>
                  <b>Contact activity</b>
                  <small>Receive updates when contacts join or come online.</small>
                </div>
                <button
                  className={`toggle ${prefs.notifyContacts ? 'on' : ''}`}
                  disabled={saving}
                  onClick={() =>
                    savePreferences({ ...prefs, notifyContacts: !prefs.notifyContacts })
                  }
                >
                  <i />
                </button>
              </div>
            </>
          ) : active === 'Audio & video' ? (
            <div className="stack-md mt-3">
              <div className="setting-row">
                <div>
                  <b>Default microphone</b>
                  <small>Used when joining a meeting room.</small>
                </div>
                <select
                  className="btn btn-outline"
                  value={prefs.preferredMicId || ''}
                  onChange={(e) =>
                    savePreferences({ ...prefs, preferredMicId: e.target.value || null })
                  }
                >
                  <option value="">System default</option>
                  {mics.map((m, idx) => (
                    <option key={m.deviceId || idx} value={m.deviceId}>
                      {m.label || `Microphone ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </div>
              <div className="setting-row">
                <div>
                  <b>Default camera</b>
                  <small>Used for video preview and conferencing.</small>
                </div>
                <select
                  className="btn btn-outline"
                  value={prefs.preferredCameraId || ''}
                  onChange={(e) =>
                    savePreferences({ ...prefs, preferredCameraId: e.target.value || null })
                  }
                >
                  <option value="">System default</option>
                  {cameras.map((c, idx) => (
                    <option key={c.deviceId || idx} value={c.deviceId}>
                      {c.label || `Camera ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : active === 'Personal information' ? (
            <div className="settings-placeholder">
              <UserIcon size={26} />
              <b>Manage your profile details</b>
              <p>Update your name, job title, bio, and profile photo on your profile page.</p>
              <Button variant="outline" onClick={() => navigate('/app/profile')}>
                Open profile
              </Button>
            </div>
          ) : active === 'Account security' ? (
            <div className="settings-placeholder">
              <Lock size={26} />
              <b>Password &amp; email verification</b>
              <p>
                Signed in as {user?.email}. You can request a password reset OTP anytime to rotate
                your credentials and revoke active sessions.
              </p>
              <Button variant="outline" onClick={() => navigate('/forgot-password')}>
                Reset password
              </Button>
            </div>
          ) : (
            <div className="settings-placeholder">
              <Volume2 size={26} />
              <b>Privacy controls</b>
              <p>Your account is visible only to verified members in your Meetly workspace.</p>
              <Button variant="outline" loading={saving} onClick={() => savePreferences(prefs)}>
                Save preferences
              </Button>
            </div>
          )}
        </section>
      </div>
    </>
  )
}
