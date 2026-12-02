import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as typeof globalThis & {
  magestadePrisma?: PrismaClient
}

export const prisma =
  globalForPrisma.magestadePrisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === 'development'
        ? ['warn', 'error']
        : ['error'],
  })

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.magestadePrisma = prisma
}

export type { PrismaClient }
export type { Database, Json, Tables, TablesInsert, TablesUpdate } from './database.types.js'
