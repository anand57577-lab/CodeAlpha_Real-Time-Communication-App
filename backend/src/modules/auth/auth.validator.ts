import { z } from 'zod'

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must not exceed 128 characters')

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Valid email address is required').toLowerCase(),
  password: passwordSchema,
})

export const verifyEmailSchema = z.object({
  email: z.string().trim().email('Valid email address is required').toLowerCase(),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Verification code must be a 6-digit number'),
})

export const resendOtpSchema = z.object({
  email: z.string().trim().email('Valid email address is required').toLowerCase(),
})

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email address is required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
  rememberMe: z.boolean().optional().default(true),
})

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Valid email address is required').toLowerCase(),
})

export const resetPasswordSchema = z.object({
  email: z.string().trim().email('Valid email address is required').toLowerCase(),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Reset code must be a 6-digit number'),
  newPassword: passwordSchema,
})
