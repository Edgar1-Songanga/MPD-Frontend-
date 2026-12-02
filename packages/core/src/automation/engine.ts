import {
  getAutomationRetryDelayMs,
  validateAutomationDefinition,
  validateAutomationExecutionRequest,
  type AutomationApprovalRequest,
  type AutomationDefinition,
  type AutomationExecutionRecord,
  type AutomationExecutionRepository,
  type AutomationExecutionRequest,
} from './index.js'

export interface AutomationAttemptRecord {
  executionId: string
  attemptNumber: number
  status: 'running' | 'succeeded' | 'failed'
  startedAt: Date
  finishedAt?: Date
  durationMs?: number
  failureCode?: string
}

export interface AutomationEngineRepository extends AutomationExecutionRepository {
  createApproval(request: AutomationApprovalRequest): Promise<void>
  recordAttempt(attempt: AutomationAttemptRecord): Promise<void>
  isApprovalApproved(tenantId: string, executionId: string): Promise<boolean>
  updateStatus(
    tenantId: string,
    executionId: string,
    status: AutomationExecutionRecord['status'],
    updatedAt: Date,
    details?: {
      attempt?: number
      nextAttemptAt?: Date
      failureCode?: string
      result?: Record<string, unknown>
      startedAt?: Date
      completedAt?: Date
    }
  ): Promise<void>
}

export interface AutomationHandlerContext {
  executionId: string
  tenantId: string
  correlationId: string
  requestedBy: string
  attempt: number
  input: Readonly<Record<string, unknown>>
}

export type AutomationHandler = (
  context: AutomationHandlerContext
) => Promise<Record<string, unknown>>

export interface AutomationEngineOptions {
  now?: () => Date
  requiresApproval?: (
    definition: AutomationDefinition,
    request: AutomationExecutionRequest
  ) => boolean | Promise<boolean>
}

export class AutomationEngine {
  private readonly now: () => Date
  private readonly requiresApproval: NonNullable<AutomationEngineOptions['requiresApproval']>

  constructor(
    private readonly repository: AutomationEngineRepository,
    private readonly handlers: ReadonlyMap<string, AutomationHandler>,
    options: AutomationEngineOptions = {}
  ) {
    this.now = options.now ?? (() => new Date())
    this.requiresApproval = options.requiresApproval ?? ((definition) =>
      definition.approvalPolicy === 'REQUIRED'
    )
  }

  async submit(
    definition: AutomationDefinition,
    request: AutomationExecutionRequest
  ): Promise<{ record: AutomationExecutionRecord; created: boolean }> {
    validateAutomationDefinition(definition)
    validateAutomationExecutionRequest(request)

    if (
      definition.id !== request.automationId ||
      definition.version !== request.automationVersion ||
      definition.trigger !== request.trigger
    ) {
      throw new Error('Automation definition does not match the execution request')
    }

    const created = await this.repository.createIfAbsent(request)
    if (!created.created) return created

    if (await this.requiresApproval(definition, request)) {
      await this.repository.createApproval({
        tenantId: request.tenantId,
        executionId: created.record.executionId,
        requestedApprover: request.requestedBy,
        reason: `Approval required for ${definition.module} automation`,
        requestedAt: this.now(),
      })
      await this.repository.updateStatus(
        request.tenantId,
        created.record.executionId,
        'WAITING_APPROVAL',
        this.now()
      )
      return {
        ...created,
        record: { ...created.record, status: 'WAITING_APPROVAL' },
      }
    }

    return created
  }

  /**
   * The worker must call this only after the approval gate has been satisfied.
   * Persistence, leases and queue claiming are supplied by the repository adapter.
   */
  async execute(
    record: AutomationExecutionRecord,
    definition: AutomationDefinition
  ): Promise<AutomationExecutionRecord> {
    if (record.status !== 'QUEUED' && record.status !== 'RETRY_SCHEDULED') {
      throw new Error('Automation execution is not eligible to run')
    }
    if (record.automationId !== definition.id || record.automationVersion !== definition.version) {
      throw new Error('Automation definition version mismatch')
    }

    const handler = this.handlers.get(definition.id)
    if (!handler) {
      await this.repository.updateStatus(
        record.tenantId,
        record.executionId,
        'FAILED',
        this.now(),
        { failureCode: 'HANDLER_NOT_REGISTERED', completedAt: this.now() }
      )
      return { ...record, status: 'FAILED', failureCode: 'HANDLER_NOT_REGISTERED' }
    }

    const attempt = record.attempt + 1
    const startedAt = this.now()
    await this.repository.updateStatus(
      record.tenantId,
      record.executionId,
      'RUNNING',
      startedAt,
      { attempt, startedAt }
    )

    await this.repository.recordAttempt({
      executionId: record.executionId,
      attemptNumber: attempt,
      status: 'running',
      startedAt,
    })

    try {
      const result = await handler({
        executionId: record.executionId,
        tenantId: record.tenantId,
        correlationId: record.correlationId,
        requestedBy: record.requestedBy,
        attempt,
        input: record.input,
      })
      const finishedAt = this.now()
      const durationMs = Math.max(0, finishedAt.getTime() - startedAt.getTime())

      await this.repository.recordAttempt({
        executionId: record.executionId,
        attemptNumber: attempt,
        status: 'succeeded',
        startedAt,
        finishedAt,
        durationMs,
      })
      await this.repository.updateStatus(
        record.tenantId,
        record.executionId,
        'SUCCEEDED',
        finishedAt,
        { attempt, result, completedAt: finishedAt }
      )
      return { ...record, status: 'SUCCEEDED', attempt, updatedAt: finishedAt }
    } catch {
      const failedAt = this.now()
      const durationMs = Math.max(0, failedAt.getTime() - startedAt.getTime())
      const failureCode = 'HANDLER_EXECUTION_FAILED'
      await this.repository.recordAttempt({
        executionId: record.executionId,
        attemptNumber: attempt,
        status: 'failed',
        startedAt,
        finishedAt: failedAt,
        durationMs,
        failureCode,
      })

      if (attempt < definition.retry.maxAttempts) {
        const nextAttemptAt = new Date(
          failedAt.getTime() + getAutomationRetryDelayMs(definition.retry, attempt)
        )
        await this.repository.updateStatus(
          record.tenantId,
          record.executionId,
          'RETRY_SCHEDULED',
          failedAt,
          { attempt, nextAttemptAt, failureCode }
        )
        return {
          ...record,
          status: 'RETRY_SCHEDULED',
          attempt,
          nextAttemptAt,
          failureCode,
          updatedAt: failedAt,
        }
      }

      await this.repository.updateStatus(
        record.tenantId,
        record.executionId,
        'FAILED',
        failedAt,
        { attempt, failureCode, completedAt: failedAt }
      )
      return {
        ...record,
        status: 'FAILED',
        attempt,
        failureCode,
        updatedAt: failedAt,
      }
    }
  }
}
