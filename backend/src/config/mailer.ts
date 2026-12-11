
import { readFileSync } from 'node:fs'
import nodemailer from 'nodemailer'
import { env } from './env'
import { AppError } from '../utils/appError'

const hasSmtpConfig = Boolean(
  env.SMTP_HOST &&
  env.SMTP_USER &&
  env.SMTP_PASS
)

export const mailer = hasSmtpConfig
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,

      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },

      tls: {
        rejectUnauthorized: true,
        minVersion: 'TLSv1.2',
        ...(env.SMTP_TLS_CA_PATH ? { ca: readFileSync(env.SMTP_TLS_CA_PATH) } : {}),
      },
    })
  : nodemailer.createTransport({
      jsonTransport: true,
    })

export async function sendMail(params: {
  to: string
  subject: string
  html: string
  text: string
}): Promise<void> {
  if (!hasSmtpConfig && !env.isTest) {
    throw new AppError(
      'Email delivery is not configured. Set SMTP_HOST, SMTP_USER, and SMTP_PASS.',
      503,
      'EMAIL_NOT_CONFIGURED'
    )
  }

  try {
    await mailer.sendMail({
      from: env.SMTP_FROM,
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
    })
  } catch (error) {
    const errorCode =
      typeof error === 'object' && error !== null && 'code' in error &&
      typeof error.code === 'string'
        ? error.code
        : undefined
    console.error('[mailer] Email delivery failed', {
      name: error instanceof Error ? error.name : 'UnknownError',
      ...(errorCode ? { code: errorCode } : {}),
    })
    throw new AppError('Email delivery failed. Please try again later.', 503, 'EMAIL_DELIVERY_FAILED')
  }
}
