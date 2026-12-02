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
  attempt: number
  max_attempts: number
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

type DomainAggregateSpec = {
  module: string
  table: string
  select: string
  clientRoles: string[]
}

const domainAggregates: Record<string, DomainAggregateSpec> = {
  employee: { module: 'workforce', table: 'client_employees', select: 'id, client_id, employment_status', clientRoles: ['owner','admin','approver'] },
  attendance: { module: 'workforce', table: 'client_attendance_entries', select: 'id, client_id, attendance_status', clientRoles: ['owner','admin','approver'] },
  payroll_period: { module: 'payroll', table: 'client_payroll_periods', select: 'id, client_id, status', clientRoles: ['owner','admin','approver'] },
  payroll_item: { module: 'payroll', table: 'client_payroll_items', select: 'id, client_id, status', clientRoles: ['owner','admin','approver'] },
  training_program: { module: 'academy', table: 'client_training_programs', select: 'id, client_id, status', clientRoles: ['owner','admin','approver','viewer'] },
  training_enrollment: { module: 'academy', table: 'client_training_enrollments', select: 'id, client_id, status', clientRoles: ['owner','admin','approver','viewer'] },
  compliance_obligation: { module: 'compliance', table: 'client_compliance_obligations', select: 'id, client_id, status, risk_level', clientRoles: ['owner','admin','approver'] },
  compliance_evidence: { module: 'compliance', table: 'client_compliance_evidence', select: 'id, client_id, status', clientRoles: ['owner','admin','approver'] },
  offshore_assignment: { module: 'offshore', table: 'client_offshore_assignments', select: 'id, client_id, status', clientRoles: ['owner','admin','approver'] },
  offshore_rotation: { module: 'offshore', table: 'client_offshore_rotations', select: 'id, client_id, status', clientRoles: ['owner','admin','approver'] },
  cv_profile: { module: 'cv_builder', table: 'client_cv_profiles', select: 'id, client_id, status', clientRoles: [] },
  integration_connection: { module: 'integrations', table: 'client_integrations', select: 'id, client_id, status', clientRoles: [] },
  integration_run: { module: 'integrations', table: 'client_integration_runs', select: 'id, client_id, status', clientRoles: [] },
}

function shouldNotifyDomainEvent(
  aggregateType: string,
  eventType: string,
  record: Record<string, unknown>
): boolean {
  const created = eventType.endsWith('.created')
  if (aggregateType === 'employee') return true
  if (aggregateType === 'attendance') return ['absent','leave'].includes(String(record.attendance_status))
  if (aggregateType === 'payroll_period') {
    return created || ['review','approved','cancelled'].includes(String(record.status))
  }
  if (aggregateType === 'payroll_item') return false
  if (aggregateType === 'training_program') {
    return !created && ['published','archived'].includes(String(record.status))
  }
  if (aggregateType === 'training_enrollment') {
    return created || ['completed','withdrawn'].includes(String(record.status))
  }
  if (aggregateType === 'compliance_obligation') {
    return created || ['overdue','fulfilled','waived'].includes(String(record.status))
  }
  if (aggregateType === 'compliance_evidence') {
    return created || ['accepted','rejected'].includes(String(record.status))
  }
  if (aggregateType === 'offshore_assignment' || aggregateType === 'offshore_rotation') {
    return created || ['active','completed','cancelled'].includes(String(record.status))
  }
  if (aggregateType === 'cv_profile') return true
  if (aggregateType === 'integration_connection') {
    return created || ['active','error','revoked'].includes(String(record.status))
  }
  if (aggregateType === 'integration_run') {
    return !created && ['failed','dead_letter'].includes(String(record.status))
  }
  return false
}

function createClientDomainNotificationHandler(
  client: SupabaseClient<any>,
  module: string,
  aggregateType: string,
  eventType: string
): AutomationHandler {
  return async (context) => {
    const spec = domainAggregates[aggregateType]
    const recordId = context.input.recordId
    if (!spec || spec.module !== module || typeof recordId !== 'string') {
      throw new Error('INVALID_DOMAIN_EVENT_REFERENCE')
    }

    const { data: record, error: recordError } = await client
      .from(spec.table)
      .select(spec.select)
      .eq('id', recordId)
      .eq('client_id', context.tenantId)
      .maybeSingle()

    if (recordError || !record) throw new Error('DOMAIN_EVENT_RECORD_NOT_FOUND')
    if (!shouldNotifyDomainEvent(aggregateType, eventType, record as unknown as Record<string, unknown>)) {
      return { notificationsPrepared: 0, skipped: 'EVENT_STATE_NOT_RELEVANT' }
    }

    const { data: assignments, error: assignmentError } = await client
      .from('client_operator_assignments')
      .select('operator_user_id')
      .eq('client_id', context.tenantId)
      .eq('status', 'active')
      .in('access_level', ['read','operate','approve'])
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

    let clientMemberIds: string[] = []
    if (spec.clientRoles.length > 0) {
      const { data: members, error: memberError } = await client
        .from('client_memberships')
        .select('user_id')
        .eq('client_id', context.tenantId)
        .eq('status', 'active')
        .in('role', spec.clientRoles)
      if (memberError) throw new Error('CLIENT_MEMBER_DIRECTORY_UNAVAILABLE')
      clientMemberIds = (members ?? []).map((item: any) => item.user_id)
    }

    const recipients = [...new Set([...activeOperatorIds, ...clientMemberIds])]
    if (recipients.length === 0) return { notificationsPrepared: 0 }

    const moduleLabels: Record<string, string> = {
      workforce: 'Workforce',
      payroll: 'Payroll',
      academy: 'Academy',
      compliance: 'Compliance',
      offshore: 'Offshore',
      cv_builder: 'CV',
      integrations: 'Integrações',
    }
    const actionLabel = eventType.endsWith('.created') ? 'novo registo' : 'actualização'
    const rows = recipients.map((recipientUserId) => ({
      client_id: context.tenantId,
      recipient_user_id: recipientUserId,
      automation_execution_id: context.executionId,
      notification_type: 'client_domain_event',
      title: `${moduleLabels[module] ?? 'Serviço'}: ${actionLabel}`,
      body: 'Foi registada uma alteração num serviço acompanhado pela equipa. Consulta o espaço autorizado para ver os detalhes.',
      resource_type: aggregateType,
      resource_id: recordId,
    }))

    const { error: notificationError } = await client
      .from('client_notifications')
      .upsert(rows, {
        onConflict: 'automation_execution_id,recipient_user_id',
        ignoreDuplicates: true,
      })
    if (notificationError) throw new Error('DOMAIN_NOTIFICATION_PERSISTENCE_FAILED')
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
      const isRequestAutomation = item.automation_id.startsWith('client-request.notify.')
      const isDomainAutomation = item.automation_id.startsWith('client-domain.notify.')
      if (!item.client_id || !item.id || (!isRequestAutomation && !isDomainAutomation)) {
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
      const allowedModules = ['workforce','payroll','academy','compliance','offshore','cv_builder','integrations']
      const definitionData = isRecord(definitionRow.definition) ? definitionRow.definition : null
      const requestDefinitionValid = isRequestAutomation &&
        definition !== null &&
        definition.id === `client-request.notify.${definition.module}` &&
        definitionData?.eventType === `${definition.module}.request.submitted`
      const aggregateType = typeof definitionData?.aggregateType === 'string' ? definitionData.aggregateType : ''
      const aggregateSpec = domainAggregates[aggregateType]
      const eventType = typeof definitionData?.eventType === 'string' ? definitionData.eventType : ''
      const domainDefinitionValid = isDomainAutomation &&
        definition !== null &&
        definition.id === `client-domain.notify.${definition.module}.${eventType.slice(definition.module.length + 1)}` &&
        allowedModules.includes(definition.module) &&
        aggregateSpec?.module === definition.module &&
        eventType.startsWith(`${definition.module}.`) &&
        execution.input.eventType === eventType

      if (
        !definition ||
        definition.id !== item.automation_id ||
        definition.version !== item.automation_version ||
        !allowedModules.includes(definition.module) ||
        !definitionData ||
        (!requestDefinitionValid && !domainDefinitionValid)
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

      const handler = requestDefinitionValid
        ? createClientRequestNotificationHandler(client)
        : createClientDomainNotificationHandler(client, definition.module, aggregateType, eventType)
      const engine = new AutomationEngine(repository, new Map([[definition.id, handler]]))
      const result = await engine.execute(execution, definition)

      if (result.status === 'SUCCEEDED') summary.succeeded += 1
      else if (result.status === 'RETRY_SCHEDULED') summary.retried += 1
      else if (result.status === 'FAILED') summary.failed += 1
      else summary.skipped += 1
    } catch {
      const nextAttempt = Math.max(0, Number(item.attempt) || 0) + 1
      const maxAttempts = Math.max(1, Number(item.max_attempts) || 1)
      const exhausted = nextAttempt >= maxAttempts
      const now = new Date()
      const delayMs = Math.min(60 * 60 * 1000, 30_000 * 2 ** Math.min(nextAttempt - 1, 7))

      await client.from('automation_executions').update({
        status: exhausted ? 'failed' : 'retry_scheduled',
        attempt: nextAttempt,
        next_attempt_at: exhausted ? null : new Date(now.getTime() + delayMs).toISOString(),
        failure_code: 'WORKER_INTERNAL_ERROR',
        locked_at: null,
        completed_at: exhausted ? now.toISOString() : null,
        updated_at: now.toISOString(),
      }).eq('id', item.id).eq('client_id', item.client_id)

      if (exhausted) summary.failed += 1
      else summary.retried += 1
    }
  }

  return NextResponse.json(summary)
}
export async function GET(request: Request) {
  return POST(request)
}
