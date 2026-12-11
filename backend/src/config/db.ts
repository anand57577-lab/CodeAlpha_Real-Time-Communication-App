import { PrismaClient } from '@prisma/client'
import { env } from './env'

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient }

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  })

if (!env.isProduction) {
  globalForPrisma.prisma = prisma
}

export async function disconnectDb(): Promise<void> {
  await prisma.$disconnect()
}
