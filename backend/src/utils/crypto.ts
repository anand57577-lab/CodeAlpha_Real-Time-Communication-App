import bcrypt from 'bcrypt'
import crypto from 'crypto'
import { env } from '../config/env'

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, env.BCRYPT_ROUNDS)
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash)
}

export function generateOtp(digits = 6): string {
  const max = 10 ** digits
  const min = 10 ** (digits - 1)
  return String(crypto.randomInt(min, max))
}

export function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex')
}

export function generateRandomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex')
}

export function generateMeetingCode(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789'
  const segment = (len: number) =>
    Array.from({ length: len }, () => alphabet[crypto.randomInt(0, alphabet.length)]).join('')
  return `${segment(3)}-${segment(4)}-${segment(3)}`
}
