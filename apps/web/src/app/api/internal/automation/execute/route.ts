import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { AutomationEngine, type AutomationDefinition, type AutomationHandler } from '@magestade/core'
import { createServiceClient } from '@/lib/supabase/service'
import { createSupabaseAutomationRepository } from '@/lib/automation/supabase-repository'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

type ClaimedExecution = {
  id: string
  client_id: string
  automation_id: string
  automation_version: number
}

function hasValidBearerToken(header: string | null, expected: string): boolean {
  if (!header?.startsWith('Bearer ')) return false
  const actual = Buffer.from(header.slice(7))
  const wanted = Buffer.from(expected)
  return actual.length === wanted.length && timingSafeEqual(actual, wanted)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function toAutomationDefinition(row: any): AutomationDefinition | null {
  if (!row || !isRecord(row.retry_policy) || !isRecord(row.definition)) return null
  const retry = row.retry_policy
  const definition = row.definition
  if (
    typeof row.automation_id !== 'string' ||
    !Number.isInteger(row.version) ||
    typeof row.module !== 'string' ||
    row.trigger_type !== 'EVENT' ||
    !['NONE', 'REQUIRED', 'CONDITIONAL'].includes(row.approval_policy) ||
    !Number.isInteger(retry.maxAttempts) ||
    typeof retry.initialDelayMs !== 'number' ||
    typeof retry.maxDelayMs !== 'number' ||
    typeof definition.description !== 'string' ||
    typeof definition.idempotent !== 'boolean' ||
    typeof definition.eventType !== 'string'
  ) return null

  return {
    id: row.automation_id,
    version: row.version,
    module: row.module,
    trigger: row.trigger_type,
    approvalPolicy: row.approval_policy,
    retry: {
      maxAttempts: Number(retry.maxAttempts),
      initialDelayMs: retry.initialDelayMs,
      maxDelayMs: retry.maxDelayMs,
    },
    idempotent: definition.idempotent,
    description: definition.description,
  }
}

function createClientRequestNotificationHandler(
  client: SupabaseClient<any>
): AutomationHandler {
  return async (context) => {
    const requestId = context.input.recordId
    if (typeof requestId !== 'string') throw new Error('INVALID_REQUEST_REFERENCE')

    const { data: serviceRequest, error: requestError } = await client
      .from('client_service_requests')
      .select('id, client_id, requested_by')
      .eq('id', requestId)
      .eq('client_id', context.tenantId)
      .maybeSingle()

    if (requestError || !serviceRequest) throw new Error('SERVICE_REQUEST_NOT_FOUND')

    const { data: assignments, error: assignmentError } = await client
      .from('client_operator_assignments')
      .select('operator_user_id')
      .eq('client_id', context.tenantId)
      .eq('status', 'active')
      .in('access_level', ['read', 'operate', 'approve'])

    if (assignmentError) throw new Error('OPERATOR_ASSIGNMENTS_UNAVAILABLE')

    const operatorIds = [...new Set((assignments ?? []).map((item: any) => item.operator_user_id))]
    let activeOperatorIds: string[] = []
    if (operatorIds.length > 0) {
      const { data: operators, error: operatorError } = await client
        .from('platform_admins')
        .select('user_id')
        .in('user_id', operatorIds)
        .eq('status', 'active')
      if (operatorError) throw new Error('OPERATOR_DIRECTORY_UNAVAILABLE')
      activeOperatorIds = (operators ?? []).map((item: any) => item.user_id)
    }

    const recipients = new Map<string, 'client_request_acknowledged' | 'client_request_received'>()
    recipients.set(serviceRequest.requested_by, 'client_request_acknowledged')
    for (const operatorId of activeOperatorIds) {
      if (!recipients.has(operatorId)) recipients.set(operatorId, 'client_request_received')
    }

    const rows = [...recipients.entries()].map(([recipientUserId, notificationType]) => ({
      client_id: context.tenantId,
      recipient_user_id: recipientUserId,
      automation_execution_id: context.executionId,
      notification_type: notificationType,
      title: notificationType === 'client_request_acknowledged'
        ? 'Pedido recebido'
        : 'Novo pedido de serviço',
      body: notificationType === 'client_request_acknowledged'
        ? 'A equipa recebeu o teu pedido e irá acompanhá-lo.'
        : 'Foi recebido um novo pedido de serviço para um cliente que acompanhas.',
      resource_type: 'service_request',
      resource_id: serviceRequest.id,
    }))

    const { error: notificationError } = await client
      .from('client_notifications')
      .upsert(rows, {
        onConflict: 'automation_execution_id,recipient_user_id',
        ignoreDuplicates: true,
      })

    if (notificationError) throw new Error('NOTIFICATION_PERSISTENCE_FAILED')
    return { notificationsPrepared: rows.length }
  }
}

export async function POST(request: Request) {
  const workerSecret = process.env.AUTOMATION_WORKER_SECRET ?? process.env.CRON_SECRET
  if (!workerSecret) {
    return NextResponse.json({ error: 'Automation worker is not configured' }, { status: 503 })
  }
  if (!hasValidBearerToken(request.headers.get('authorization'), workerSecret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let batchSize = 20
  try {
    const body: unknown = await request.json()
    if (isRecord(body) && body.batchSize !== undefined) {
      if (!Number.isInteger(body.batchSize) || Number(body.batchSize) < 1 || Number(body.batchSize) > 50) {
        return NextResponse.json({ error: 'batchSize must be between 1 and 50' }, { status: 400 })
      }
      batchSize = Number(body.batchSize)
    }
  } catch {
    // An empty body uses the bounded default batch.
  }

  const client = createServiceClient() as unknown as SupabaseClient<any>
  const { data: control, error: controlError } = await client
    .from('platform_operation_controls')
    .select('operational_state, implementation_state')
    .eq('operation_key', 'automation_engine')
    .maybeSingle()

  if (
    controlError ||
    !control ||
    control.operational_state !== 'enabled' ||
    control.implementation_state !== 'available'
  ) {
    return NextResponse.json({ error: 'Automation engine is not enabled for execution' }, { status: 503 })
  }

  const { data, error } = await client.rpc('claim_automation_executions', { p_limit: batchSize })
  if (error) return NextResponse.json({ error: 'Unable to claim automation executions' }, { status: 503 })

  const claimed = (data ?? []) as ClaimedExecution[]
  const summary = { claimed: claimed.length, succeeded: 0, retried: 0, failed: 0, skipped: 0 }
  const repository = createSupabaseAutomationRepository()

  for (const item of claimed) {
    try {
      if (!item.client_id || !item.id || !item.automation_id.startsWith('client-request.notify.')) {
        await client.from('automation_executions').update({
          status: 'failed',
          failure_code: 'AUTOMATION_NOT_ALLOWLISTED',
          completed_at: new Date().toISOString(),
          locked_at: null,
        }).eq('id', item.id)
        summary.failed += 1
        continue
      }

      const [{ data: definitionRow, error: definitionError }, execution] = await Promise.all([
        client
          .from('automation_definitions')
          .select('automation_id, version, module, trigger_type, approval_policy, retry_policy, definition, is_enabled')
          .eq('automation_id', item.automation_id)
          .eq('version', item.automation_version)
          .maybeSingle(),
        repository.getById(item.client_id, item.id),
      ])

      if (definitionError || !definitionRow || !definitionRow.is_enabled || !execution) {
        await client.from('automation_executions').update({
          status: 'failed',
          failure_code: 'AUTOMATION_DEFINITION_UNAVAILABLE',
          completed_at: new Date().toISOString(),
          locked_at: null,
        }).eq('id', item.id)
        summary.failed += 1
        continue
      }

      const definition = toAutomationDefinition(definitionRow)
      if (
        !definition ||
        definition.id !== item.automation_id ||
        definition.version !== item.automation_version ||
        definition.module !== 'workforce' && !['payroll','academy','compliance','offshore','cv_builder','integrations'].includes(definition.module) ||
        !isRecord(definitionRow.definition) ||
        definitionRow.definition.eventType !== `${definition.module}.request.submitted`
      ) {
        await client.from('automation_executions').update({
          status: 'failed',
          failure_code: 'AUTOMATION_DEFINITION_INVALID',
          completed_at: new Date().toISOString(),
          locked_at: null,
        }).eq('id', item.id)
        summary.failed += 1
        continue
      }

      const handler = createClientRequestNotificationHandler(client)
      const engine = new AutomationEngine(repository, new Map([[definition.id, handler]]))
      const result = await engine.execute(execution, definition)

      if (result.status === 'SUCCEEDED') summary.succeeded += 1
      else if (result.status === 'RETRY_SCHEDULED') summary.retried += 1
      else if (result.status === 'FAILED') summary.failed += 1
      else summary.skipped += 1
    } catch {
      await client.from('automation_executions').update({
        status: 'retry_scheduled',
        next_attempt_at: new Date(Date.now() + 30_000).toISOString(),
        failure_code: 'WORKER_INTERNAL_ERROR',
        locked_at: null,
        updated_at: new Date().toISOString(),
      }).eq('id', item.id)
      summary.retried += 1
    }
  }

  return NextResponse.json(summary)
}
export async function GET(request: Request) {
  return POST(request)
}
