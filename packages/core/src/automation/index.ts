export type AutomationTrigger = 'EVENT' | 'SCHEDULE' | 'MANUAL' | 'WEBHOOK'

export type AutomationExecutionStatus =
  | 'QUEUED'
  | 'RUNNING'
  | 'WAITING_APPROVAL'
  | 'RETRY_SCHEDULED'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'CANCELLED'

export type AutomationApprovalPolicy = 'NONE' | 'REQUIRED' | 'CONDITIONAL'

export interface AutomationRetryPolicy {
  /** Maximum total attempts, including the first attempt. */
  maxAttempts: number
  /** Initial delay before a retry, in milliseconds. */
  initialDelayMs: number
  /** Upper bound for the exponential delay, in milliseconds. */
  maxDelayMs: number
}

export interface AutomationDefinition {
  id: string
  version: number
  module: string
  trigger: AutomationTrigger
  approvalPolicy: AutomationApprovalPolicy
  retry: AutomationRetryPolicy
  /** Explicitly declare whether the action may be repeated safely. */
  idempotent: boolean
  /** Human-readable operational intent; never executable code. */
  description: string
}

export interface AutomationExecutionRequest {
  tenantId: string
  automationId: string
  automationVersion: number
  idempotencyKey: string
  correlationId: string
  requestedBy: string | null
  trigger: AutomationTrigger
  input: Record<string, unknown>
}

export interface AutomationExecutionRecord extends AutomationExecutionRequest {
  executionId: string
  status: AutomationExecutionStatus
  approvalRequired: boolean
  attempt: number
  createdAt: Date
  updatedAt: Date
  nextAttemptAt?: Date
  failureCode?: string
}

export interface AutomationApprovalRequest {
  tenantId: string
  executionId: string
  requestedApprover: string | null
  reason: string
  requestedAt: Date
}

export interface AutomationExecutionCreateOptions {
  approvalRequired: boolean
  /** Persist the approval row in the same transaction as the execution. */
  approval?: Omit<AutomationApprovalRequest, 'executionId'>
}

export interface AutomationExecutionRepository {
  /** Must atomically enforce idempotency and persist any required approval gate. */
  createIfAbsent(
    request: AutomationExecutionRequest,
    options: AutomationExecutionCreateOptions
  ): Promise<{ record: AutomationExecutionRecord; created: boolean }>
  getById(tenantId: string, executionId: string): Promise<AutomationExecutionRecord | null>
  updateStatus(
    tenantId: string,
    executionId: string,
    status: AutomationExecutionStatus,
    updatedAt: Date,
    details?: { attempt?: number; nextAttemptAt?: Date; failureCode?: string }
  ): Promise<void>
}

export function validateAutomationDefinition(
  definition: AutomationDefinition
): void {
  if (!definition.id.trim()) throw new Error('Automation id is required')
  if (!definition.module.trim()) throw new Error('Automation module is required')
  if (!Number.isInteger(definition.version) || definition.version < 1) {
    throw new Error('Automation version must be a positive integer')
  }
  if (!Number.isInteger(definition.retry.maxAttempts) || definition.retry.maxAttempts < 1) {
    throw new Error('Automation maxAttempts must be a positive integer')
  }
  if (!Number.isFinite(definition.retry.initialDelayMs) || definition.retry.initialDelayMs < 0) {
    throw new Error('Automation initialDelayMs must be non-negative')
  }
  if (!Number.isFinite(definition.retry.maxDelayMs) || definition.retry.maxDelayMs < definition.retry.initialDelayMs) {
    throw new Error('Automation maxDelayMs must be at least initialDelayMs')
  }
  if (!definition.description.trim()) throw new Error('Automation description is required')
}

export function validateAutomationExecutionRequest(
  request: AutomationExecutionRequest
): void {
  for (const [field, value] of Object.entries({
    tenantId: request.tenantId,
    automationId: request.automationId,
    idempotencyKey: request.idempotencyKey,
    correlationId: request.correlationId,
  })) {
    if (!value.trim()) throw new Error(`Automation ${field} is required`)
  }
  if (request.requestedBy !== null && !request.requestedBy.trim()) {
    throw new Error('Automation requestedBy must be a valid user id or null')
  }
  if (!Number.isInteger(request.automationVersion) || request.automationVersion < 1) {
    throw new Error('Automation version must be a positive integer')
  }
  if (!request.input || typeof request.input !== 'object' || Array.isArray(request.input)) {
    throw new Error('Automation input must be an object')
  }
}

/** Deterministic exponential delay; persistence and scheduling belong to the worker adapter. */
export function getAutomationRetryDelayMs(
  policy: AutomationRetryPolicy,
  failedAttempt: number
): number {
  if (!Number.isInteger(failedAttempt) || failedAttempt < 1) {
    throw new Error('failedAttempt must be a positive integer')
  }
  if (!Number.isFinite(policy.initialDelayMs) || policy.initialDelayMs < 0) {
    throw new Error('initialDelayMs must be non-negative')
  }
  if (!Number.isFinite(policy.maxDelayMs) || policy.maxDelayMs < policy.initialDelayMs) {
    throw new Error('maxDelayMs must be at least initialDelayMs')
  }

  const delay = policy.initialDelayMs * 2 ** (failedAttempt - 1)
  return Math.min(delay, policy.maxDelayMs)
}

/** Tenant identity is part of the key to prevent cross-customer deduplication. */
export function buildAutomationIdempotencyScope(
  tenantId: string,
  automationId: string,
  idempotencyKey: string
): string {
  if (!tenantId.trim() || !automationId.trim() || !idempotencyKey.trim()) {
    throw new Error('Tenant, automation and idempotency key are required')
  }
  return [tenantId, automationId, idempotencyKey]
    .map((part) => encodeURIComponent(part.trim()))
    .join(':')
}

export * from './engine.js'
