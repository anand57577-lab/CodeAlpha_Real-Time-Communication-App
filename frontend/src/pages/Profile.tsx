import { useEffect, useRef, useState } from 'react'
import { Briefcase, Camera, Mail, Phone, Save } from 'lucide-react'
import PageHeader from '../components/ui/PageHeader'
import Button from '../components/ui/Button'
import { useAppStore } from '../store/useAppStore'
import { useToast } from '../components/ui/Toast'
import { apiRequest, apiUpload } from '../services/api'
import type { User } from '../types'

export default function Profile() {
  const { user, setUser } = useAppStore()
  const [name, setName] = useState(user?.name || '')
  const [jobTitle, setJobTitle] = useState(user?.jobTitle || '')
  const [phone, setPhone] = useState(user?.phone || '')
  const [bio, setBio] = useState(user?.bio || '')
  const [saving, setSaving] = useState(false)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const toast = useToast()

  useEffect(() => {
    if (user) {
      setName(user.name)
      setJobTitle(user.jobTitle || '')
      setPhone(user.phone || '')
      setBio(user.bio || '')
    }
  }, [user])

  const saveProfile = async () => {
    if (!name.trim()) {
      toast.push('Full name cannot be empty.', 'error')
      return
    }
    setSaving(true)
    try {
      const updated = await apiRequest<User>('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({
          name: name.trim(),
          jobTitle: jobTitle.trim() || null,
          phone: phone.trim() || null,
          bio: bio.trim() || null,
        }),
      })
      setUser(updated)
      toast.push('Profile updated.')
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Failed to update profile.', 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleAvatarChange = async (file?: File) => {
    if (!file) return
    setUploadingAvatar(true)
    try {
      const formData = new FormData()
      formData.append('avatar', file)
      const updated = await apiUpload<User>('/users/me/avatar', formData)
      setUser(updated)
      toast.push('Profile photo updated.')
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Failed to upload profile photo.', 'error')
    } finally {
      setUploadingAvatar(false)
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="A LITTLE ABOUT YOU"
        title="Your profile"
        description="Make sure people know it's you."
      />
      <section className="panel profile-panel">
        <div className="profile-cover" />
        <div className="profile-avatar-wrap">
          <span className="avatar avatar-profile overflow-hidden">
            {user?.avatar ? (
              <img src={user.avatar} alt={name} className="w-full h-full object-cover" />
            ) : (
              (name || 'M').slice(0, 1).toUpperCase()
            )}
          </span>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => handleAvatarChange(e.target.files?.[0])}
          />
          <button
            type="button"
            className="avatar-edit"
            disabled={uploadingAvatar}
            onClick={() => fileInputRef.current?.click()}
            aria-label="Upload profile photo"
          >
            <Camera size={15} />
          </button>
        </div>
        <div className="profile-fields">
          <label>
            Full name
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Role or title
            <div className="input-icon">
              <Briefcase size={16} />
              <input
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder="e.g. Product Designer"
              />
            </div>
          </label>
          <label>
            Phone (optional)
            <div className="input-icon">
              <Phone size={16} />
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 (555) 000-0000"
              />
            </div>
          </label>
          <label>
            Short bio
            <input
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="A brief note about what you work on"
            />
          </label>
          <label>
            Email address
            <div className="input-icon">
              <Mail size={16} />
              <input value={user?.email || ''} disabled />
            </div>
            <small className="text-muted">Email address is managed by your verified account.</small>
          </label>
          <Button onClick={saveProfile} loading={saving}>
            <Save size={16} /> Save changes
          </Button>
        </div>
      </section>
    </>
  )
}
