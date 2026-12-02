import { describe, expect, it } from 'vitest'
import {
  buildAutomationIdempotencyScope,
  getAutomationRetryDelayMs,
  validateAutomationDefinition,
  validateAutomationExecutionRequest,
  type AutomationDefinition,
  type AutomationExecutionRequest,
} from './index.js'

const definition: AutomationDefinition = {
  id: 'workforce.employee-onboarding',
  version: 1,
  module: 'workforce',
  trigger: 'EVENT',
  approvalPolicy: 'CONDITIONAL',
  retry: { maxAttempts: 4, initialDelayMs: 1_000, maxDelayMs: 8_000 },
  idempotent: true,
  description: 'Coordinate the approved employee onboarding workflow.',
}

const request: AutomationExecutionRequest = {
  tenantId: 'client-123',
  automationId: definition.id,
  automationVersion: 1,
  idempotencyKey: 'request-456',
  correlationId: 'trace-789',
  requestedBy: 'user-123',
  trigger: 'EVENT',
  input: { employeeReference: 'EMP-001' },
}

describe('automation contracts', () => {
  it('accepts a valid automation definition and execution request', () => {
    expect(() => validateAutomationDefinition(definition)).not.toThrow()
    expect(() => validateAutomationExecutionRequest(request)).not.toThrow()
  })

  it('requires tenant identity and idempotency for each execution', () => {
    expect(() => validateAutomationExecutionRequest({ ...request, tenantId: ' ' })).toThrow(
      'Automation tenantId is required'
    )
    expect(() => validateAutomationExecutionRequest({ ...request, idempotencyKey: '' })).toThrow(
      'Automation idempotencyKey is required'
    )
  })

  it('rejects invalid retry policies', () => {
    expect(() => validateAutomationDefinition({
      ...definition,
      retry: { maxAttempts: 0, initialDelayMs: 1_000, maxDelayMs: 8_000 },
    })).toThrow('Automation maxAttempts must be a positive integer')
  })

  it('calculates bounded exponential retry delays', () => {
    expect(getAutomationRetryDelayMs(definition.retry, 1)).toBe(1_000)
    expect(getAutomationRetryDelayMs(definition.retry, 2)).toBe(2_000)
    expect(getAutomationRetryDelayMs(definition.retry, 3)).toBe(4_000)
    expect(getAutomationRetryDelayMs(definition.retry, 5)).toBe(8_000)
  })

  it('scopes idempotency to a tenant and automation', () => {
    expect(buildAutomationIdempotencyScope('tenant A', 'payroll.run', 'cycle/1')).toBe(
      'tenant%20A:payroll.run:cycle%2F1'
    )
    expect(buildAutomationIdempotencyScope('tenant-A', 'payroll.run', 'cycle/1')).not.toBe(
      buildAutomationIdempotencyScope('tenant-B', 'payroll.run', 'cycle/1')
    )
  })
})
