import type { DomainEvent } from '../types/index.js'

export type DomainEventHandler = (event: DomainEvent) => Promise<void>

/**
 * In-process event dispatcher for local workflows.
 * This is not a durable queue or transactional outbox and must not be used
 * as the sole delivery mechanism for business-critical events in production.
 */
export class EventBus {
  private handlers = new Map<string, Set<DomainEventHandler>>()

  subscribe(eventType: string, handler: DomainEventHandler): () => void {
    const handlers = this.handlers.get(eventType) ?? new Set<DomainEventHandler>()
    handlers.add(handler)
    this.handlers.set(eventType, handlers)

    return () => {
      handlers.delete(handler)
      if (handlers.size === 0) this.handlers.delete(eventType)
    }
  }

  async publish(event: DomainEvent): Promise<void> {
    const handlers = Array.from(this.handlers.get(event.type) ?? [])
    const results = await Promise.allSettled(handlers.map((handler) => handler(event)))
    const failures = results
      .filter((result): result is PromiseRejectedResult => result.status === 'rejected')
      .map((result) => result.reason)

    if (failures.length > 0) {
      throw new AggregateError(
        failures,
        `One or more handlers failed for domain event ${event.type}`
      )
    }
  }
}

export const eventBus = new EventBus()
