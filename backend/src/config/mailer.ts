
import { readFileSync } from 'node:fs'
import nodemailer from 'nodemailer'
import { env } from './env'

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
  const info = await mailer.sendMail({
    from: env.SMTP_FROM,
    to: params.to,
    subject: params.subject,
    html: params.html,
    text: params.text,
  })

  if (!hasSmtpConfig && !env.isTest) {
    console.info(
      `[mailer:dev] Prepared email to ${params.to} | Subject: ${params.subject} | MessageId: ${info.messageId}`
    )
  }
}
