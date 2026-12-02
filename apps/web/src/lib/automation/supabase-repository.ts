import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  AutomationExecutionCreateOptions,
  AutomationExecutionRecord,
  AutomationExecutionRepository,
  AutomationExecutionRequest,
  AutomationExecutionStatus,
  AutomationTrigger,
} from '@magestade/core'
import type {
  AutomationAttemptRecord,
  AutomationEngineRepository,
} from '@magestade/core'
import { createServiceClient } from '@/lib/supabase/service'

type DatabaseExecution = {
  id: string
  client_id: string
  automation_id: string
  automation_version: number
  idempotency_key: string
  correlation_id: string
  trigger_type: AutomationTrigger
  requested_by: string | null
  status: string
  approval_required: boolean
  attempt: number
  input: Record<string, unknown>
  created_at: string
  updated_at: string
  next_attempt_at: string | null
  failure_code: string | null
}

const statusToDatabase: Record<AutomationExecutionStatus, string> = {
  QUEUED: 'queued',
  RUNNING: 'running',
  WAITING_APPROVAL: 'waiting_approval',
  RETRY_SCHEDULED: 'retry_scheduled',
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
}

const statusFromDatabase: Record<string, AutomationExecutionStatus> = {
  queued: 'QUEUED',
  running: 'RUNNING',
  waiting_approval: 'WAITING_APPROVAL',
  retry_scheduled: 'RETRY_SCHEDULED',
  succeeded: 'SUCCEEDED',
  failed: 'FAILED',
  cancelled: 'CANCELLED',
}

function mapExecution(row: DatabaseExecution): AutomationExecutionRecord {
  const status = statusFromDatabase[row.status]
  if (!status) throw new Error('Database returned an unknown automation status')

  return {
    tenantId: row.client_id,
    automationId: row.automation_id,
    automationVersion: row.automation_version,
    idempotencyKey: row.idempotency_key,
    correlationId: row.correlation_id,
    requestedBy: row.requested_by,
    trigger: row.trigger_type,
    input: row.input,
    executionId: row.id,
    status,
    approvalRequired: row.approval_required,
    attempt: row.attempt,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
    ...(row.next_attempt_at ? { nextAttemptAt: new Date(row.next_attempt_at) } : {}),
    ...(row.failure_code ? { failureCode: row.failure_code } : {}),
  }
}

export class SupabaseAutomationRepository implements AutomationEngineRepository {
  constructor(private readonly client: SupabaseClient<any>) {}

  async createIfAbsent(
    request: AutomationExecutionRequest,
    options: AutomationExecutionCreateOptions
  ): Promise<{ record: AutomationExecutionRecord; created: boolean }> {
    const { data, error } = await this.client.rpc('create_automation_execution', {
      p_client_id: request.tenantId,
      p_automation_id: request.automationId,
      p_automation_version: request.automationVersion,
      p_idempotency_key: request.idempotencyKey,
      p_correlation_id: request.correlationId,
      p_trigger_type: request.trigger,
      p_requested_by: request.requestedBy,
      p_input: request.input,
      p_approval_required: options.approvalRequired,
      p_requested_approver: options.approval?.requestedApprover ?? null,
      p_approval_reason: options.approval?.reason ?? null,
    })

    if (error) throw new Error('Unable to persist the automation execution')
    const payload = data as unknown as {
      record?: DatabaseExecution
      created?: boolean
    } | null

    if (!payload?.record || typeof payload.created !== 'boolean') {
      throw new Error('Automation execution RPC returned an invalid response')
    }

    return {
      record: mapExecution(payload.record),
      created: payload.created,
    }
  }

  async getById(
    tenantId: string,
    executionId: string
  ): Promise<AutomationExecutionRecord | null> {
    const { data, error } = await this.client
      .from('automation_executions')
      .select('*')
      .eq('client_id', tenantId)
      .eq('id', executionId)
      .maybeSingle()

    if (error) throw new Error('Unable to retrieve the automation execution')
    return data ? mapExecution(data as unknown as DatabaseExecution) : null
  }

  async updateStatus(
    tenantId: string,
    executionId: string,
    status: AutomationExecutionStatus,
    updatedAt: Date,
    details?: {
      attempt?: number
      nextAttemptAt?: Date
      failureCode?: string
      result?: Record<string, unknown>
      startedAt?: Date
      completedAt?: Date
    }
  ): Promise<void> {
    const update: Record<string, unknown> = {
      status: statusToDatabase[status],
      updated_at: updatedAt.toISOString(),
    }

    if (details?.attempt !== undefined) update.attempt = details.attempt
    if (details?.nextAttemptAt !== undefined) {
      update.next_attempt_at = details.nextAttemptAt.toISOString()
    } else if (status !== 'RETRY_SCHEDULED') {
      update.next_attempt_at = null
    }
    if (details?.failureCode !== undefined) {
      update.failure_code = details.failureCode
    } else if (status === 'RUNNING' || status === 'SUCCEEDED') {
      update.failure_code = null
    }
    if (details?.result !== undefined) update.result = details.result
    if (details?.startedAt !== undefined) update.started_at = details.startedAt.toISOString()
    if (details?.completedAt !== undefined) update.completed_at = details.completedAt.toISOString()
    if (status !== 'RUNNING') update.locked_at = null

    const { data, error } = await this.client
      .from('automation_executions')
      .update(update)
      .eq('client_id', tenantId)
      .eq('id', executionId)
      .select('id')
      .maybeSingle()

    if (error || !data) throw new Error('Unable to update the automation execution')
  }

  async recordAttempt(attempt: AutomationAttemptRecord): Promise<void> {
    const { error } = await this.client
      .from('automation_execution_attempts')
      .upsert(
        {
          execution_id: attempt.executionId,
          attempt_number: attempt.attemptNumber,
          status: attempt.status,
          started_at: attempt.startedAt.toISOString(),
          finished_at: attempt.finishedAt?.toISOString() ?? null,
          duration_ms: attempt.durationMs ?? null,
          failure_code: attempt.failureCode ?? null,
        },
        { onConflict: 'execution_id,attempt_number' }
      )

    if (error) throw new Error('Unable to persist the automation attempt')
  }

  async isApprovalApproved(tenantId: string, executionId: string): Promise<boolean> {
    const { data, error } = await this.client
      .from('automation_approvals')
      .select('decision')
      .eq('client_id', tenantId)
      .eq('execution_id', executionId)
      .maybeSingle()

    if (error) throw new Error('Unable to verify the automation approval')
    return data?.decision === 'approved'
  }
}

export function createSupabaseAutomationRepository(): AutomationExecutionRepository & AutomationEngineRepository {
  return new SupabaseAutomationRepository(
    createServiceClient() as unknown as SupabaseClient<any>
  )
}
