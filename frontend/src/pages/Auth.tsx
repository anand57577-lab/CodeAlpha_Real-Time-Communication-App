import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, Mail, ShieldCheck } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import Button from '../components/ui/Button'
import { useToast } from '../components/ui/Toast'
import { ApiError, apiRequest } from '../services/api'
import { connectSocket } from '../services/socket'
import { useAppStore } from '../store/useAppStore'
import type { User } from '../types'

type Mode = 'login' | 'register' | 'verify' | 'forgot' | 'reset'

export default function Auth({ mode }: { mode: Mode }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [resendingCode, setResendingCode] = useState(false)
  const [resendCooldown, setResendCooldown] = useState(0)

  const navigate = useNavigate()
  const location = useLocation()
  const toast = useToast()
  const setAuth = useAppStore((s) => s.setAuth)

  useEffect(() => {
    if (mode === 'verify') {
      const pending = sessionStorage.getItem('meetly-pending-email')
      if (pending && !email) setEmail(pending)
    } else if (mode === 'reset') {
      const pendingReset = sessionStorage.getItem('meetly-reset-email')
      if (pendingReset && !email) setEmail(pendingReset)
    }
  }, [mode, email])

  useEffect(() => {
    if (resendCooldown <= 0) return
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [resendCooldown])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      if (mode === 'register') {
        await apiRequest('/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name: name.trim(), email: email.trim(), password }),
        })
        sessionStorage.setItem('meetly-pending-email', email.trim())
        toast.push('Account created. Enter the 6-digit verification code sent to your email.')
        navigate('/verify-email')
      } else if (mode === 'verify') {
        const targetEmail = (email || sessionStorage.getItem('meetly-pending-email') || '').trim()
        await apiRequest('/auth/verify-email', {
          method: 'POST',
          body: JSON.stringify({ email: targetEmail, code: code.trim() }),
        })
        sessionStorage.removeItem('meetly-pending-email')
        toast.push('Email verified. You can now sign in.')
        navigate('/login')
      } else if (mode === 'forgot') {
        await apiRequest('/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email: email.trim() }),
        })
        sessionStorage.setItem('meetly-reset-email', email.trim())
        toast.push('If the account exists, a reset code has been sent.')
        navigate('/reset-password')
      } else if (mode === 'reset') {
        const targetEmail = (email || sessionStorage.getItem('meetly-reset-email') || '').trim()
        await apiRequest('/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({
            email: targetEmail,
            code: code.trim(),
            newPassword: password,
          }),
        })
        sessionStorage.removeItem('meetly-reset-email')
        toast.push('Password reset successfully. Please sign in.')
        navigate('/login')
      } else {
        const data = await apiRequest<{ accessToken: string; user: User }>('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: email.trim(), password }),
        })
        setAuth(data.user, data.accessToken)
        connectSocket(data.accessToken)
        const redirectTo = (location.state as { from?: string } | null)?.from || '/app'
        navigate(redirectTo, { replace: true })
      }
    } catch (error) {
      if (error instanceof ApiError && error.code === 'EMAIL_NOT_VERIFIED') {
        sessionStorage.setItem('meetly-pending-email', email.trim())
        toast.push('Please verify your email before signing in.', 'info')
        navigate('/verify-email')
        return
      }
      toast.push(error instanceof Error ? error.message : 'Something went wrong.', 'error')
    } finally {
      setLoading(false)
    }
  }

  const handleResendOtp = async () => {
    if (resendingCode || resendCooldown > 0) return
    const targetEmail = (email || sessionStorage.getItem('meetly-pending-email') || '').trim()
    if (!targetEmail) {
      toast.push('Please enter your email address first.', 'error')
      return
    }
    setResendingCode(true)
    try {
      await apiRequest('/auth/resend-otp', {
        method: 'POST',
        body: JSON.stringify({ email: targetEmail }),
      })
      setResendCooldown(60)
      toast.push('A new verification code has been requested.', 'info')
    } catch (error) {
      toast.push(error instanceof Error ? error.message : 'Could not resend code.', 'error')
    } finally {
      setResendingCode(false)
    }
  }

  const titles: Record<Mode, [string, string]> = {
    login: ['Welcome back.', 'Pick up right where your team left off.'],
    register: ['Make space for good work.', 'Create your account and bring your people together.'],
    verify: ['One small check.', 'Confirm your email to make this space yours.'],
    forgot: ['Forgot your password?', 'No worries. We’ll send a reset code to your email.'],
    reset: ['Choose a new password.', 'Enter the 6-digit code from your email and set a new password.'],
  }

  return (
    <div className="auth-page">
      <Link to="/" className="auth-back">
        <ArrowLeft size={16} /> Back to home
      </Link>
      <div className="auth-layout">
        <div className="auth-aside">
          <Link to="/" className="brand">
            <span className="brand-mark">M</span>
            <span>
              MEETLY<span className="brand-dot">.</span>
            </span>
          </Link>
          <div className="auth-aside-copy">
            <div className="eyebrow">GOOD TO HAVE YOU HERE</div>
            <h2>
              Work better
              <br />
              when we&apos;re
              <br />
              <span>in the same room.</span>
            </h2>
            <p>
              Conversations, calls and creative collaboration — all in one considered space.
            </p>
          </div>
          <div className="auth-aside-foot">
            <span>✳</span> CONNECT. COMMUNICATE. COLLABORATE.
          </div>
          <div className="auth-deco-circle" />
        </div>
        <div className="auth-form-side">
          <form className="auth-form" onSubmit={submit}>
            <div className="auth-mobile-brand">
              <span className="brand-mark">M</span> MEETLY.
            </div>
            <div className="eyebrow">
              {mode === 'verify'
                ? 'EMAIL VERIFICATION'
                : mode === 'reset'
                ? 'PASSWORD RESET'
                : 'YOUR WORKSPACE AWAITS'}
            </div>
            <h1>{titles[mode][0]}</h1>
            <p className="auth-subtitle">{titles[mode][1]}</p>

            {mode === 'register' && (
              <label>
                Full name
                <input
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Alex Morgan"
                  autoComplete="name"
                />
              </label>
            )}

            {(mode !== 'verify' || !sessionStorage.getItem('meetly-pending-email')) && (
              <label>
                Email address
                <div className="input-icon">
                  <Mail size={17} />
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    autoComplete="email"
                  />
                </div>
              </label>
            )}

            {mode === 'verify' && (
              <>
                <div className={`verify-symbol ${loading ? 'is-verifying' : ''}`} aria-hidden="true">
                  <Mail size={28} />
                  <ShieldCheck size={23} className="verify-shield" />
                </div>
                <p className="verify-copy">
                  We sent a 6-digit code to{' '}
                  <b>{email || sessionStorage.getItem('meetly-pending-email') || 'your email address'}</b>.
                </p>
                <label>
                  Verification code
                  <input
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                  />
                </label>
              </>
            )}

            {mode === 'reset' && (
              <label>
                Reset code
                <div className="input-icon">
                  <KeyRound size={17} />
                  <input
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6-digit code"
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                  />
                </div>
              </label>
            )}

            {(mode === 'login' || mode === 'register' || mode === 'reset') && (
              <label>
                {mode === 'reset' ? 'New password' : 'Password'}
                <div className="input-icon">
                  <input
                    required
                    type={showPassword ? 'text' : 'password'}
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </label>
            )}

            {mode === 'login' && (
              <div className="form-between">
                <label className="check-label">
                  <input type="checkbox" defaultChecked /> Remember me
                </label>
                <Link to="/forgot-password">Forgot password?</Link>
              </div>
            )}

            <Button type="submit" loading={loading} className="w-full btn-lg">
              {mode === 'login'
                ? 'Sign in'
                : mode === 'register'
                ? 'Create account'
                : mode === 'verify'
                ? 'Verify email'
                : mode === 'reset'
                ? 'Reset password'
                : 'Send reset code'}{' '}
              <ArrowRight size={17} />
            </Button>

            {mode === 'verify' && (
              <button
                type="button"
                className="resend-link"
                disabled={resendCooldown > 0 || resendingCode}
                onClick={handleResendOtp}
              >
                {resendingCode
                  ? 'Sending a new code...'
                  : resendCooldown > 0
                  ? `Resend available in ${resendCooldown}s`
                  : "Didn't get a code? Resend email"}
              </button>
            )}

            <div className="auth-switch">
              {mode === 'login' ? (
                <>
                  New to Meetly? <Link to="/register">Create an account</Link>
                </>
              ) : mode === 'register' ? (
                <>
                  Already have an account? <Link to="/login">Sign in</Link>
                </>
              ) : mode === 'verify' ? (
                <>
                  Wrong email? <Link to="/register">Go back</Link>
                </>
              ) : mode === 'reset' ? (
                <>
                  Need a new code? <Link to="/forgot-password">Request again</Link>
                </>
              ) : (
                <>
                  Remembered it? <Link to="/login">Sign in</Link>
                </>
              )}
            </div>
            <div className="auth-secure">
              <ShieldCheck size={15} /> Your information is protected and kept private.
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
