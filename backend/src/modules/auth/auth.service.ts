import crypto from 'crypto'
import { prisma } from '../../config/db'
import { env } from '../../config/env'
import { sendMail } from '../../config/mailer'
import { AppError } from '../../utils/appError'
import { generateOtp, hashPassword, hashToken, verifyPassword } from '../../utils/crypto'
import {
  parseDurationMs,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../../utils/jwt'

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex')
  const bufB = Buffer.from(b, 'hex')
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

function formatAuthUser(user: {
  id: string
  name: string
  email: string
  isVerified: boolean
  isOnline: boolean
  profile?: {
    avatarUrl: string | null
    jobTitle: string | null
    bio: string | null
    phone: string | null
    darkMeetingMode: boolean
    notifyMessages: boolean
    notifyMeetings: boolean
    notifyContacts: boolean
    preferredCameraId: string | null
    preferredMicId: string | null
  } | null
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    isVerified: user.isVerified,
    online: user.isOnline,
    avatar: user.profile?.avatarUrl ?? undefined,
    jobTitle: user.profile?.jobTitle ?? undefined,
    bio: user.profile?.bio ?? undefined,
    phone: user.profile?.phone ?? undefined,
    preferences: user.profile
      ? {
          darkMeetingMode: user.profile.darkMeetingMode,
          notifyMessages: user.profile.notifyMessages,
          notifyMeetings: user.profile.notifyMeetings,
          notifyContacts: user.profile.notifyContacts,
          preferredCameraId: user.profile.preferredCameraId,
          preferredMicId: user.profile.preferredMicId,
        }
      : undefined,
  }
}

async function createAndSendVerificationOtp(userId: string, name: string, email: string) {
  const otp = generateOtp(6)
  const otpHash = hashToken(otp)
  const expiresAt = new Date(Date.now() + env.OTP_EXPIRY_MINUTES * 60 * 1000)

  await prisma.$transaction([
    prisma.emailVerification.updateMany({
      where: { userId, consumedAt: null },
      data: { consumedAt: new Date() },
    }),
    prisma.emailVerification.create({
      data: { userId, otpHash, expiresAt },
    }),
  ])

  await sendMail({
    to: email,
    subject: 'Verify your Meetly account',
    text: `Hi ${name}, your Meetly verification code is ${otp}. It expires in ${env.OTP_EXPIRY_MINUTES} minutes.`,
    html: `<div style="font-family:sans-serif;max-width:480px;margin:auto;padding:24px;border:1px solid #eee;border-radius:12px;">
      <h2 style="margin:0 0 12px;color:#171717;">Verify your Meetly email</h2>
      <p style="color:#555;line-height:1.6;">Hi ${name}, enter the 6-digit verification code below to activate your Meetly workspace:</p>
      <div style="margin:20px 0;padding:16px;background:#fff21a;color:#171717;font-size:28px;font-weight:700;letter-spacing:6px;text-align:center;border-radius:10px;">${otp}</div>
      <p style="color:#777;font-size:13px;">This code expires in ${env.OTP_EXPIRY_MINUTES} minutes. If you did not request this, you can safely ignore this email.</p>
    </div>`,
  })
}

async function issueSessionTokens(
  user: { id: string; email: string },
  meta: { userAgent?: string; ipAddress?: string }
) {
  const jti = crypto.randomUUID()
  const accessToken = signAccessToken(user.id, user.email)
  const refreshToken = signRefreshToken(user.id, jti)
  const refreshTtlMs = parseDurationMs(env.REFRESH_TOKEN_EXPIRES_IN)
  const expiresAt = new Date(Date.now() + refreshTtlMs)

  await prisma.refreshToken.create({
    data: {
      id: jti,
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      expiresAt,
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
    },
  })

  return { accessToken, refreshToken, refreshTtlMs }
}

export async function registerUser(input: { name: string; email: string; password: string }) {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
  })

  if (existing && existing.isVerified) {
    throw AppError.conflict('An account with this email already exists', 'EMAIL_EXISTS')
  }

  const passwordHash = await hashPassword(input.password)

  const user = existing
    ? await prisma.user.update({
        where: { id: existing.id },
        data: { name: input.name, passwordHash },
      })
    : await prisma.user.create({
        data: {
          name: input.name,
          email: input.email,
          passwordHash,
          isVerified: false,
          profile: { create: {} },
        },
      })

  await createAndSendVerificationOtp(user.id, user.name, user.email)

  return {
    email: user.email,
    requiresVerification: true,
  }
}

export async function verifyEmailOtp(input: { email: string; code: string }) {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
  })

  if (!user) {
    throw AppError.badRequest('Invalid verification code or email')
  }

  if (user.isVerified) {
    return { verified: true, email: user.email }
  }

  const record = await prisma.emailVerification.findFirst({
    where: { userId: user.id, consumedAt: null },
    orderBy: { createdAt: 'desc' },
  })

  if (!record) {
    throw AppError.badRequest('No active verification code found. Please request a new code.')
  }

  if (record.expiresAt < new Date()) {
    throw AppError.badRequest('Verification code has expired. Please request a new code.')
  }

  if (record.attempts >= env.OTP_MAX_ATTEMPTS) {
    throw AppError.tooManyRequests('Too many invalid attempts. Please request a new verification code.')
  }

  const candidateHash = hashToken(input.code)
  const matches = safeEqualHex(candidateHash, record.otpHash)

  if (!matches) {
    const nextAttempts = record.attempts + 1
    await prisma.emailVerification.update({
      where: { id: record.id },
      data: {
        attempts: nextAttempts,
        ...(nextAttempts >= env.OTP_MAX_ATTEMPTS ? { consumedAt: new Date() } : {}),
      },
    })
    throw AppError.badRequest('Invalid verification code')
  }

  await prisma.$transaction([
    prisma.emailVerification.update({
      where: { id: record.id },
      data: { consumedAt: new Date() },
    }),
    prisma.user.update({
      where: { id: user.id },
      data: { isVerified: true },
    }),
  ])

  return { verified: true, email: user.email }
}

export async function resendVerificationOtp(email: string) {
  const user = await prisma.user.findUnique({ where: { email } })

  if (!user || user.isVerified) {
    return { sent: true }
  }

  const latest = await prisma.emailVerification.findFirst({
    where: { userId: user.id },
    orderBy: { createdAt: 'desc' },
  })

  if (
    latest &&
    Date.now() - latest.createdAt.getTime() < env.OTP_RESEND_COOLDOWN_SECONDS * 1000
  ) {
    throw AppError.tooManyRequests(
      `Please wait ${env.OTP_RESEND_COOLDOWN_SECONDS} seconds before requesting another verification code.`
    )
  }

  await createAndSendVerificationOtp(user.id, user.name, user.email)
  return { sent: true }
}

export async function loginUser(
  input: { email: string; password: string },
  meta: { userAgent?: string; ipAddress?: string }
) {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    include: { profile: true },
  })

  if (!user) {
    throw AppError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS')
  }

  const valid = await verifyPassword(input.password, user.passwordHash)
  if (!valid) {
    throw AppError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS')
  }

  if (!user.isVerified) {
    throw AppError.forbidden('Please verify your email address before signing in', 'EMAIL_NOT_VERIFIED')
  }

  const { accessToken, refreshToken, refreshTtlMs } = await issueSessionTokens(user, meta)

  return {
    accessToken,
    refreshToken,
    refreshTtlMs,
    user: formatAuthUser(user),
  }
}

export async function refreshSession(
  rawRefreshToken: string | undefined,
  meta: { userAgent?: string; ipAddress?: string }
) {
  if (!rawRefreshToken) {
    throw AppError.unauthorized('Refresh token missing', 'REFRESH_MISSING')
  }

  let payload
  try {
    payload = verifyRefreshToken(rawRefreshToken)
  } catch {
    throw AppError.unauthorized('Invalid or expired refresh token', 'REFRESH_INVALID')
  }

  const tokenHash = hashToken(rawRefreshToken)
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: { include: { profile: true } } },
  })

  if (!stored || stored.userId !== payload.sub) {
    throw AppError.unauthorized('Refresh session not found', 'REFRESH_INVALID')
  }

  if (stored.revokedAt) {
    // Token reuse detected: revoke all active refresh tokens for this user
    await prisma.refreshToken.updateMany({
      where: { userId: stored.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    })
    throw AppError.unauthorized('Session compromised. Please sign in again.', 'REFRESH_REUSED')
  }

  if (stored.expiresAt < new Date()) {
    throw AppError.unauthorized('Refresh session expired. Please sign in again.', 'REFRESH_EXPIRED')
  }

  if (!stored.user.isVerified) {
    throw AppError.forbidden('Email address is not verified', 'EMAIL_NOT_VERIFIED')
  }

  const { accessToken, refreshToken: nextRefreshToken, refreshTtlMs } = await issueSessionTokens(
    stored.user,
    meta
  )

  await prisma.refreshToken.update({
    where: { id: stored.id },
    data: {
      revokedAt: new Date(),
      replacedById: nextRefreshToken ? hashToken(nextRefreshToken).slice(0, 24) : null,
    },
  })

  return {
    accessToken,
    refreshToken: nextRefreshToken,
    refreshTtlMs,
    user: formatAuthUser(stored.user),
  }
}

export async function logoutSession(rawRefreshToken: string | undefined) {
  if (!rawRefreshToken) return
  const tokenHash = hashToken(rawRefreshToken)
  await prisma.refreshToken.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  })
}

export async function requestPasswordReset(email: string) {
  const user = await prisma.user.findUnique({ where: { email } })

  if (!user || !user.isVerified) {
    return { sent: true }
  }

  const latest = await prisma.passwordResetToken.findFirst({
    where: { userId: user.id },
    orderBy: { createdAt: 'desc' },
  })

  if (
    latest &&
    Date.now() - latest.createdAt.getTime() < env.OTP_RESEND_COOLDOWN_SECONDS * 1000
  ) {
    throw AppError.tooManyRequests(
      `Please wait ${env.OTP_RESEND_COOLDOWN_SECONDS} seconds before requesting another reset code.`
    )
  }

  const otp = generateOtp(6)
  const otpHash = hashToken(otp)
  const expiresAt = new Date(Date.now() + env.PASSWORD_RESET_EXPIRY_MINUTES * 60 * 1000)

  await prisma.$transaction([
    prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    }),
    prisma.passwordResetToken.create({
      data: { userId: user.id, otpHash, expiresAt },
    }),
  ])

  await sendMail({
    to: user.email,
    subject: 'Reset your Meetly password',
    text: `Hi ${user.name}, your Meetly password reset code is ${otp}. It expires in ${env.PASSWORD_RESET_EXPIRY_MINUTES} minutes.`,
    html: `<div style="font-family:sans-serif;max-width:480px;margin:auto;padding:24px;border:1px solid #eee;border-radius:12px;">
      <h2 style="margin:0 0 12px;color:#171717;">Reset your Meetly password</h2>
      <p style="color:#555;line-height:1.6;">Hi ${user.name}, use the 6-digit code below to reset your password:</p>
      <div style="margin:20px 0;padding:16px;background:#a66bff;color:#171717;font-size:28px;font-weight:700;letter-spacing:6px;text-align:center;border-radius:10px;">${otp}</div>
      <p style="color:#777;font-size:13px;">This code expires in ${env.PASSWORD_RESET_EXPIRY_MINUTES} minutes.</p>
    </div>`,
  })

  return { sent: true }
}

export async function resetPasswordWithOtp(input: {
  email: string
  code: string
  newPassword: string
}) {
  const user = await prisma.user.findUnique({ where: { email: input.email } })
  if (!user) {
    throw AppError.badRequest('Invalid reset code or email')
  }

  const record = await prisma.passwordResetToken.findFirst({
    where: { userId: user.id, usedAt: null },
    orderBy: { createdAt: 'desc' },
  })

  if (!record) {
    throw AppError.badRequest('No active password reset code found')
  }

  if (record.expiresAt < new Date()) {
    throw AppError.badRequest('Password reset code has expired')
  }

  if (record.attempts >= env.OTP_MAX_ATTEMPTS) {
    throw AppError.tooManyRequests('Too many invalid attempts. Please request a new reset code.')
  }

  const candidateHash = hashToken(input.code)
  if (!safeEqualHex(candidateHash, record.otpHash)) {
    const nextAttempts = record.attempts + 1
    await prisma.passwordResetToken.update({
      where: { id: record.id },
      data: {
        attempts: nextAttempts,
        ...(nextAttempts >= env.OTP_MAX_ATTEMPTS ? { usedAt: new Date() } : {}),
      },
    })
    throw AppError.badRequest('Invalid password reset code')
  }

  const passwordHash = await hashPassword(input.newPassword)

  await prisma.$transaction([
    prisma.passwordResetToken.update({
      where: { id: record.id },
      data: { usedAt: new Date() },
    }),
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    }),
    prisma.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ])

  return { reset: true }
}
