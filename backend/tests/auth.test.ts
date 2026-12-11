import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockState = vi.hoisted(() => ({
  users: new Map<string, any>(),
  verifications: [] as any[],
  refreshTokens: new Map<string, any>(),
  passwordResets: [] as any[],
  lastMailText: '' as string,
}))

vi.mock('../src/config/mailer', () => ({
  sendMail: vi.fn(async (params: { text: string }) => {
    mockState.lastMailText = params.text
  }),
  mailer: {},
}))

vi.mock('../src/config/db', () => {
  const userModel = {
    findUnique: vi.fn(async ({ where, include }: any) => {
      const found = Array.from(mockState.users.values()).find(
        (u) => (where.email && u.email === where.email) || (where.id && u.id === where.id)
      )
      if (!found) return null
      return include?.profile ? { ...found, profile: found.profile ?? null } : { ...found }
    }),
    create: vi.fn(async ({ data }: any) => {
      const id = `user_${mockState.users.size + 1}`
      const user = {
        id,
        name: data.name,
        email: data.email,
        passwordHash: data.passwordHash,
        isVerified: Boolean(data.isVerified),
        isOnline: false,
        profile: data.profile ? { avatarUrl: null, darkMeetingMode: false, notifyMessages: true, notifyMeetings: true, notifyContacts: true, jobTitle: null, bio: null, phone: null, preferredCameraId: null, preferredMicId: null } : null,
      }
      mockState.users.set(id, user)
      return user
    }),
    update: vi.fn(async ({ where, data }: any) => {
      const u = mockState.users.get(where.id)
      if (!u) throw new Error('Not found')
      Object.assign(u, data)
      return u
    }),
  }

  const emailVerificationModel = {
    findFirst: vi.fn(async ({ where }: any) => {
      const matches = mockState.verifications.filter(
        (v) => v.userId === where.userId && (where.consumedAt === null ? v.consumedAt === null : true)
      )
      return matches.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null
    }),
    create: vi.fn(async ({ data }: any) => {
      const rec = {
        id: `ev_${mockState.verifications.length + 1}`,
        ...data,
        attempts: 0,
        consumedAt: null,
        createdAt: new Date(),
      }
      mockState.verifications.push(rec)
      return rec
    }),
    update: vi.fn(async ({ where, data }: any) => {
      const rec = mockState.verifications.find((v) => v.id === where.id)
      if (rec) Object.assign(rec, data)
      return rec
    }),
    updateMany: vi.fn(async ({ where, data }: any) => {
      for (const v of mockState.verifications) {
        if (v.userId === where.userId && (where.consumedAt === null ? v.consumedAt === null : true)) {
          Object.assign(v, data)
        }
      }
      return { count: 1 }
    }),
  }

  const refreshTokenModel = {
    findUnique: vi.fn(async ({ where, include }: any) => {
      const rt = Array.from(mockState.refreshTokens.values()).find((t) => t.tokenHash === where.tokenHash)
      if (!rt) return null
      if (include?.user) {
        const user = mockState.users.get(rt.userId)
        return { ...rt, user }
      }
      return rt
    }),
    create: vi.fn(async ({ data }: any) => {
      const rt = { ...data, revokedAt: null, replacedById: null, createdAt: new Date() }
      mockState.refreshTokens.set(rt.id, rt)
      return rt
    }),
    update: vi.fn(async ({ where, data }: any) => {
      const rt = mockState.refreshTokens.get(where.id)
      if (rt) Object.assign(rt, data)
      return rt
    }),
    updateMany: vi.fn(async ({ where, data }: any) => {
      for (const rt of mockState.refreshTokens.values()) {
        const matchUser = where.userId ? rt.userId === where.userId : true
        const matchHash = where.tokenHash ? rt.tokenHash === where.tokenHash : true
        const matchRevoked = where.revokedAt === null ? rt.revokedAt === null : true
        if (matchUser && matchHash && matchRevoked) {
          Object.assign(rt, data)
        }
      }
      return { count: 1 }
    }),
  }

  const passwordResetTokenModel = {
    findFirst: vi.fn(async ({ where }: any) => {
      const matches = mockState.passwordResets.filter(
        (r) => r.userId === where.userId && (where.usedAt === null ? r.usedAt === null : true)
      )
      return matches.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null
    }),
    create: vi.fn(async ({ data }: any) => {
      const rec = {
        id: `pr_${mockState.passwordResets.length + 1}`,
        ...data,
        attempts: 0,
        usedAt: null,
        createdAt: new Date(),
      }
      mockState.passwordResets.push(rec)
      return rec
    }),
    update: vi.fn(async ({ where, data }: any) => {
      const rec = mockState.passwordResets.find((r) => r.id === where.id)
      if (rec) Object.assign(rec, data)
      return rec
    }),
    updateMany: vi.fn(async ({ where, data }: any) => {
      for (const r of mockState.passwordResets) {
        if (r.userId === where.userId && (where.usedAt === null ? r.usedAt === null : true)) {
          Object.assign(r, data)
        }
      }
      return { count: 1 }
    }),
  }

  return {
    prisma: {
      user: userModel,
      emailVerification: emailVerificationModel,
      refreshToken: refreshTokenModel,
      passwordResetToken: passwordResetTokenModel,
      $transaction: vi.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
    },
    disconnectDb: vi.fn(),
  }
})

import { createApp } from '../src/app'

function extractOtp(mailText: string): string {
  const match = /\b(\d{6})\b/.exec(mailText)
  if (!match) throw new Error(`OTP not found in mail: ${mailText}`)
  return match[1]
}

describe('Authentication Flow', () => {
  const app = createApp()

  beforeEach(() => {
    mockState.users.clear()
    mockState.verifications.length = 0
    mockState.refreshTokens.clear()
    mockState.passwordResets.length = 0
    mockState.lastMailText = ''
  })

  it('registers, prevents unverified login, verifies OTP, logs in, rotates refresh cookie, and detects token reuse', async () => {
    const regRes = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Alex Morgan', email: 'alex@example.com', password: 'Password123!' })

    expect(regRes.status).toBe(201)
    expect(regRes.body.data.requiresVerification).toBe(true)
    const otp = extractOtp(mockState.lastMailText)

    // Unverified login must be blocked
    const unverifiedLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alex@example.com', password: 'Password123!' })
    expect(unverifiedLogin.status).toBe(403)
    expect(unverifiedLogin.body.code).toBe('EMAIL_NOT_VERIFIED')

    // Wrong OTP attempt
    const wrongOtp = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'alex@example.com', code: '000000' })
    expect(wrongOtp.status).toBe(400)

    // Correct OTP
    const verifyRes = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'alex@example.com', code: otp })
    expect(verifyRes.status).toBe(200)
    expect(verifyRes.body.data.verified).toBe(true)

    // Login succeeds and issues accessToken + httpOnly cookie
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alex@example.com', password: 'Password123!' })
    expect(loginRes.status).toBe(200)
    expect(loginRes.body.data.accessToken).toBeTruthy()
    expect(loginRes.body.data.user.email).toBe('alex@example.com')

    const cookies = loginRes.headers['set-cookie']
    expect(cookies).toBeDefined()
    const firstCookie = cookies[0]
    expect(firstCookie).toContain('HttpOnly')

    // Refresh rotates cookie
    const refreshRes = await request(app).post('/api/auth/refresh').set('Cookie', firstCookie)
    expect(refreshRes.status).toBe(200)
    expect(refreshRes.body.data.accessToken).toBeTruthy()
    const rotatedCookie = refreshRes.headers['set-cookie'][0]
    expect(rotatedCookie).not.toBe(firstCookie)

    // Reusing old refresh token triggers reuse detection and revokes sessions
    const reuseRes = await request(app).post('/api/auth/refresh').set('Cookie', firstCookie)
    expect(reuseRes.status).toBe(401)
    expect(reuseRes.body.code).toBe('REFRESH_REUSED')

    // Rotated cookie is now also revoked
    const afterReuseRes = await request(app).post('/api/auth/refresh').set('Cookie', rotatedCookie)
    expect(afterReuseRes.status).toBe(401)
  })

  it('supports forgot-password and reset-password with OTP', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ name: 'Sarah Chen', email: 'sarah@example.com', password: 'Password123!' })
    const verifyOtp = extractOtp(mockState.lastMailText)

    await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'sarah@example.com', code: verifyOtp })

    const forgotRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'sarah@example.com' })
    expect(forgotRes.status).toBe(200)

    const resetOtp = extractOtp(mockState.lastMailText)
    const resetRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ email: 'sarah@example.com', code: resetOtp, newPassword: 'NewPassword456!' })
    expect(resetRes.status).toBe(200)

    const oldLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'sarah@example.com', password: 'Password123!' })
    expect(oldLogin.status).toBe(401)

    const newLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'sarah@example.com', password: 'NewPassword456!' })
    expect(newLogin.status).toBe(200)
  })
})
