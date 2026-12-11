import dotenv from 'dotenv'
import { z } from 'zod'

dotenv.config()

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().max(65535),
  NODE_ENV: z.enum(['development', 'test', 'production']),
  CORS_ORIGINS: z.string().min(1),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 characters'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 characters'),
  ACCESS_TOKEN_EXPIRES_IN: z.string().regex(/^[1-9]\d*[smhd]$/),
  REFRESH_TOKEN_EXPIRES_IN: z.string().regex(/^[1-9]\d*[smhd]$/),

  SMTP_HOST: z.string(),
  SMTP_PORT: z.coerce.number().int().positive().max(65535),
  SMTP_USER: z.string(),
  SMTP_PASS: z.string(),
  SMTP_FROM: z.string().min(1),
  SMTP_TLS_CA_PATH: z.string().optional(),

  CLOUDINARY_CLOUD_NAME: z.string(),
  CLOUDINARY_API_KEY: z.string(),
  CLOUDINARY_API_SECRET: z.string(),
  CLOUDINARY_UPLOAD_FOLDER: z.string().min(1),

  MAX_FILE_SIZE_MB: z.coerce.number().positive(),
  UPLOAD_DIR: z.string().min(1),

  STUN_URL: z.string().min(1),
  TURN_URL: z.string(),
  TURN_USERNAME: z.string(),
  TURN_CREDENTIAL: z.string(),

  MEETING_BASE_URL: z.string().url(),

  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(16),
  OTP_EXPIRY_MINUTES: z.coerce.number().int().positive(),
  PASSWORD_RESET_EXPIRY_MINUTES: z.coerce.number().int().positive(),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().positive(),
  OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().positive(),
  DEFAULT_MEETING_MAX_PARTICIPANTS: z.coerce.number().int().positive(),
  MAX_MEETING_PARTICIPANTS: z.coerce.number().int().positive(),

  RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().positive(),
  API_RATE_LIMIT: z.coerce.number().int().positive(),
  AUTH_RATE_LIMIT: z.coerce.number().int().positive(),
  OTP_RATE_LIMIT: z.coerce.number().int().positive(),
  TRUST_PROXY_HOPS: z.coerce.number().int().nonnegative(),
  JSON_BODY_LIMIT: z.string().min(1),
})
.superRefine((config, context) => {
  const origins = config.CORS_ORIGINS.split(',').map((origin) => origin.trim())
  if (
    origins.some((origin) => {
      try {
        const url = new URL(origin)
        return !['http:', 'https:'].includes(url.protocol) || url.origin !== origin
      } catch {
        return true
      }
    })
  ) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['CORS_ORIGINS'],
      message: 'CORS_ORIGINS must contain comma-separated HTTP(S) origins without paths',
    })
  }

  const cloudinarySettings = [
    config.CLOUDINARY_CLOUD_NAME,
    config.CLOUDINARY_API_KEY,
    config.CLOUDINARY_API_SECRET,
  ]
  if (cloudinarySettings.some(Boolean) && !cloudinarySettings.every(Boolean)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['CLOUDINARY_API_SECRET'],
      message: 'Provide all Cloudinary settings or leave all three empty',
    })
  }

  if (config.DEFAULT_MEETING_MAX_PARTICIPANTS > config.MAX_MEETING_PARTICIPANTS) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['DEFAULT_MEETING_MAX_PARTICIPANTS'],
      message: 'The default meeting size cannot exceed MAX_MEETING_PARTICIPANTS',
    })
  }

  if (config.NODE_ENV === 'production') {
    if (!usesHttps(config.MEETING_BASE_URL)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['MEETING_BASE_URL'],
        message: 'MEETING_BASE_URL must use HTTPS in production',
      })
    }

    if (origins.some((origin) => !origin.startsWith('https://'))) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['CORS_ORIGINS'],
        message: 'CORS_ORIGINS must use HTTPS in production',
      })
    }

    if (!config.SMTP_HOST || !config.SMTP_USER || !config.SMTP_PASS) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SMTP_HOST'],
        message: 'SMTP_HOST, SMTP_USER, and SMTP_PASS are required in production',
      })
    }

    if (
      config.JWT_ACCESS_SECRET.length < 32 ||
      config.JWT_REFRESH_SECRET.length < 32 ||
      config.JWT_ACCESS_SECRET === config.JWT_REFRESH_SECRET ||
      /change-me|example/i.test(config.JWT_ACCESS_SECRET) ||
      /change-me|example/i.test(config.JWT_REFRESH_SECRET)
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_ACCESS_SECRET'],
        message: 'Production JWT secrets must be unique, non-placeholder values of at least 32 characters',
      })
    }
  }
})

function usesHttps(value: string) {
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors)
  process.exit(1)
}

export const env = {
  ...parsed.data,
  corsOrigins: parsed.data.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  isProduction: parsed.data.NODE_ENV === 'production',
  isTest: parsed.data.NODE_ENV === 'test',
}
