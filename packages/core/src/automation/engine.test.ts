import { describe, expect, it, vi } from 'vitest'
import {
  AutomationEngine,
  type AutomationEngineRepository,
  type AutomationExecutionRecord,
  type AutomationDefinition,
  type AutomationExecutionRequest,
} from './index.js'

const definition: AutomationDefinition = {
  id: 'workforce.employee-onboarding',
  version: 1,
  module: 'workforce',
  trigger: 'EVENT',
  approvalPolicy: 'NONE',
  retry: { maxAttempts: 3, initialDelayMs: 100, maxDelayMs: 1_000 },
  idempotent: true,
  description: 'Run the approved employee onboarding workflow.',
}

const request: AutomationExecutionRequest = {
  tenantId: 'client-1',
  automationId: definition.id,
  automationVersion: 1,
  idempotencyKey: 'event-1',
  correlationId: 'trace-1',
  requestedBy: 'user-1',
  trigger: 'EVENT',
  input: { employeeId: 'employee-1' },
}

const record: AutomationExecutionRecord = {
  ...request,
  executionId: 'execution-1',
  status: 'QUEUED',
  approvalRequired: false,
  attempt: 0,
  createdAt: new Date('2026-12-02T10:00:00.000Z'),
  updatedAt: new Date('2026-12-02T10:00:00.000Z'),
}

function repository(overrides: Partial<AutomationEngineRepository> = {}) {
  const base: AutomationEngineRepository = {
    createIfAbsent: vi.fn(async () => ({ record, created: true })),
    getById: vi.fn(async () => record),
    updateStatus: vi.fn(async () => undefined),
    recordAttempt: vi.fn(async () => undefined),
    isApprovalApproved: vi.fn(async () => false),
  }
  return { ...base, ...overrides }
}

describe('AutomationEngine', () => {
  it('creates an approval gate before execution when required', async () => {
    const repo = repository()
    const engine = new AutomationEngine(repo, new Map(), {
      now: () => new Date('2026-12-02T10:01:00.000Z'),
    })

    const result = await engine.submit(
      { ...definition, approvalPolicy: 'REQUIRED' },
      request
    )

    expect(result.record.status).toBe('WAITING_APPROVAL')
    expect(result.record.approvalRequired).toBe(true)
    expect(repo.createIfAbsent).toHaveBeenCalledWith(
      request,
      expect.objectContaining({
        approvalRequired: true,
        approval: expect.objectContaining({ requestedApprover: null }),
      })
    )
  })

  it('refuses to execute an approval-gated record without an approval decision', async () => {
    const repo = repository()
    const engine = new AutomationEngine(repo, new Map([[definition.id, async () => ({ accepted: true })]]))

    await expect(engine.execute({ ...record, approvalRequired: true }, definition)).rejects.toThrow(
      'Automation approval has not been granted'
    )
  })

  it('does not recreate an existing idempotent execution', async () => {
    const repo = repository({
      createIfAbsent: vi.fn(async () => ({
        record: { ...record, status: 'SUCCEEDED' as const },
        created: false,
      })),
    })
    const engine = new AutomationEngine(repo, new Map())

    const result = await engine.submit(definition, request)

    expect(result.created).toBe(false)
    expect(result.record.status).toBe('SUCCEEDED')
    expect(repo.createIfAbsent).toHaveBeenCalledOnce()
  })

  it('records successful execution and persists its result', async () => {
    const repo = repository()
    const engine = new AutomationEngine(
      repo,
      new Map([[definition.id, async () => ({ accepted: true })]])
    )

    const result = await engine.execute(record, definition)

    expect(result.status).toBe('SUCCEEDED')
    expect(result.attempt).toBe(1)
    expect(repo.recordAttempt).toHaveBeenCalledTimes(2)
    expect(repo.updateStatus).toHaveBeenLastCalledWith(
      record.tenantId,
      record.executionId,
      'SUCCEEDED',
      expect.any(Date),
      expect.objectContaining({ result: { accepted: true }, attempt: 1 })
    )
  })

  it('schedules a bounded retry after a handler failure', async () => {
    const repo = repository()
    const engine = new AutomationEngine(
      repo,
      new Map([[definition.id, async () => { throw new Error('private provider detail') }]]),
      { now: () => new Date('2026-12-02T10:00:00.000Z') }
    )

    const result = await engine.execute(record, definition)

    expect(result.status).toBe('RETRY_SCHEDULED')
    expect(result.failureCode).toBe('HANDLER_EXECUTION_FAILED')
    expect(result.nextAttemptAt?.toISOString()).toBe('2026-12-02T10:00:00.100Z')
  })

  it('does not convert persistence failures into handler retries', async () => {
    const handler = vi.fn(async () => ({ accepted: true }))
    const repo = repository({
      recordAttempt: vi.fn()
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error('database unavailable')),
    })
    const engine = new AutomationEngine(repo, new Map([[definition.id, handler]]))

    await expect(engine.execute(record, definition)).rejects.toThrow('database unavailable')
    expect(handler).toHaveBeenCalledOnce()
    expect(repo.updateStatus).not.toHaveBeenCalledWith(
      record.tenantId,
      record.executionId,
      'RETRY_SCHEDULED',
      expect.any(Date),
      expect.anything()
    )
  })

  it('fails closed when no handler is registered', async () => {
    const repo = repository()
    const engine = new AutomationEngine(repo, new Map())

    const result = await engine.execute(record, definition)

    expect(result.status).toBe('FAILED')
    expect(result.failureCode).toBe('HANDLER_NOT_REGISTERED')
  })
})
