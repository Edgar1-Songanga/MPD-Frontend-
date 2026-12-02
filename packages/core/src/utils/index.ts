import { randomUUID } from 'node:crypto'

export * from './logger.js'

export function generateId(): string {
  return randomUUID()
}
