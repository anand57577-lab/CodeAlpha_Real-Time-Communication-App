import http from 'http'
import { createApp } from './app'
import { disconnectDb, prisma } from './config/db'
import { env } from './config/env'
import { initSocketServer } from './sockets'

async function bootstrap() {
  await prisma.$connect()

  const app = createApp()
  const server = http.createServer(app)
  initSocketServer(server)

  server.listen(env.PORT, () => {
    console.info(`Meetly backend listening on port ${env.PORT} (${env.NODE_ENV})`)
  })

  const shutdown = async (signal: string) => {
    console.info(`Received ${signal}. Shutting down gracefully...`)
    server.close(async () => {
      await disconnectDb()
      process.exit(0)
    })
    setTimeout(() => process.exit(1), 10000).unref()
  }

  process.on('SIGINT', () => shutdown('SIGINT'))
  process.on('SIGTERM', () => shutdown('SIGTERM'))
}

bootstrap().catch((err) => {
  console.error('Failed to start Meetly backend:', err)
  process.exit(1)
})
