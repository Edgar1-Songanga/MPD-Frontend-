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
  resolveApprover?: (
    definition: AutomationDefinition,
    request: AutomationExecutionRequest
  ) => string | null | Promise<string | null>
}

export class AutomationEngine {
  private readonly now: () => Date
  private readonly requiresApproval: NonNullable<AutomationEngineOptions['requiresApproval']>
  private readonly resolveApprover: NonNullable<AutomationEngineOptions['resolveApprover']>

  constructor(
    private readonly repository: AutomationEngineRepository,
    private readonly handlers: ReadonlyMap<string, AutomationHandler>,
    options: AutomationEngineOptions = {}
  ) {
    this.now = options.now ?? (() => new Date())
    // Conditional approvals fail closed unless a domain-specific evaluator is supplied.
    this.requiresApproval = options.requiresApproval ?? ((definition) =>
      definition.approvalPolicy !== 'NONE'
    )
    // Never assume that the requester is an authorised approver.
    this.resolveApprover = options.resolveApprover ?? (() => null)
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

    const approvalRequired = await this.requiresApproval(definition, request)
    const created = await this.repository.createIfAbsent(request, approvalRequired)
    if (!created.created) return created

    if (!approvalRequired) {
      return {
        ...created,
        record: { ...created.record, approvalRequired: false },
      }
    }

    await this.repository.createApproval({
      tenantId: request.tenantId,
      executionId: created.record.executionId,
      requestedApprover: await this.resolveApprover(definition, request),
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
      record: {
        ...created.record,
        approvalRequired: true,
        status: 'WAITING_APPROVAL',
      },
    }
  }

  /**
   * A worker calls this only after atomically claiming the execution.
   * Approval is checked again immediately before the handler is invoked.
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
    if (
      record.approvalRequired &&
      !(await this.repository.isApprovalApproved(record.tenantId, record.executionId))
    ) {
      throw new Error('Automation approval has not been granted')
    }

    const handler = this.handlers.get(definition.id)
    if (!handler) {
      const failedAt = this.now()
      await this.repository.updateStatus(
        record.tenantId,
        record.executionId,
        'FAILED',
        failedAt,
        { failureCode: 'HANDLER_NOT_REGISTERED', completedAt: failedAt }
      )
      return {
        ...record,
        status: 'FAILED',
        failureCode: 'HANDLER_NOT_REGISTERED',
        updatedAt: failedAt,
      }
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
