import { describe, expect, it, vi } from 'vitest'
import { EventBus } from '../src/events/event-bus.js'
import type { DomainEvent } from '../src/types/index.js'

const event: DomainEvent = {
  id: 'event-1',
  type: 'workforce.employee.created',
  aggregateId: 'employee-1',
  aggregateType: 'employee',
  data: { employeeId: 'employee-1' },
  timestamp: new Date('2026-12-02T00:00:00.000Z'),
  version: 1,
  causedBy: 'user-1',
  correlationId: 'correlation-1',
}

describe('EventBus', () => {
  it('delivers an event to subscribed handlers', async () => {
    const bus = new EventBus()
    const handler = vi.fn().mockResolvedValue(undefined)
    bus.subscribe(event.type, handler)

    await bus.publish(event)

    expect(handler).toHaveBeenCalledWith(event)
  })

  it('allows a handler to unsubscribe', async () => {
    const bus = new EventBus()
    const handler = vi.fn().mockResolvedValue(undefined)
    const unsubscribe = bus.subscribe(event.type, handler)
    unsubscribe()

    await bus.publish(event)

    expect(handler).not.toHaveBeenCalled()
  })

  it('propagates handler failures instead of silently losing events', async () => {
    const bus = new EventBus()
    bus.subscribe(event.type, async () => {
      throw new Error('delivery failed')
    })

    await expect(bus.publish(event)).rejects.toBeInstanceOf(AggregateError)
  })
})
