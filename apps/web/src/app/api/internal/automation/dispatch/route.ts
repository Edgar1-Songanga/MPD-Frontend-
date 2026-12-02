import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createServiceClient } from '@/lib/supabase/service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type AutomationRequestedPayload = {
  automationId?: unknown
  automationVersion?: unknown
  triggerType?: unknown
  requestedBy?: unknown
  input?: unknown
  approvalRequired?: unknown
  requestedApprover?: unknown
  approvalReason?: unknown
}

type OutboxEvent = {
  id: string
  client_id: string | null
  event_type: string
  idempotency_key: string
  correlation_id: string
  payload: AutomationRequestedPayload
  attempts: number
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

function parsePayload(value: unknown): AutomationRequestedPayload | null {
  if (!isRecord(value)) return null
  const automationId = value.automationId
  const automationVersion = value.automationVersion
  const triggerType = value.triggerType ?? 'EVENT'
  const input = value.input ?? {}

  if (
    typeof automationId !== 'string' ||
    !/^[a-z][a-z0-9_.-]{2,119}$/.test(automationId) ||
    !Number.isInteger(automationVersion) ||
    Number(automationVersion) < 1 ||
    triggerType !== 'EVENT' ||
    !isRecord(input)
  ) {
    return null
  }

  if (value.requestedBy !== undefined && value.requestedBy !== null && typeof value.requestedBy !== 'string') {
    return null
  }
  if (value.requestedApprover !== undefined && value.requestedApprover !== null && typeof value.requestedApprover !== 'string') {
    return null
  }
  if (value.approvalRequired !== undefined && typeof value.approvalRequired !== 'boolean') {
    return null
  }
  if (value.approvalReason !== undefined && typeof value.approvalReason !== 'string') {
    return null
  }

  return {
    automationId,
    automationVersion: Number(automationVersion),
    triggerType,
    requestedBy: value.requestedBy ?? null,
    input,
    approvalRequired: value.approvalRequired ?? false,
    requestedApprover: value.requestedApprover ?? null,
    approvalReason: value.approvalReason ?? null,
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

  let batchSize = 25
  try {
    const body: unknown = await request.json()
    if (isRecord(body) && body.batchSize !== undefined) {
      if (!Number.isInteger(body.batchSize) || Number(body.batchSize) < 1 || Number(body.batchSize) > 100) {
        return NextResponse.json({ error: 'batchSize must be between 1 and 100' }, { status: 400 })
      }
      batchSize = Number(body.batchSize)
    }
  } catch {
    // Empty request bodies use the bounded default batch.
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

  const { data, error } = await client.rpc('claim_automation_outbox', {
    p_limit: batchSize,
  })
  if (error) {
    return NextResponse.json({ error: 'Unable to claim automation events' }, { status: 503 })
  }

  const events = (data ?? []) as OutboxEvent[]
  const summary = { claimed: events.length, dispatched: 0, retried: 0, deadLettered: 0, stateUpdateErrors: 0 }

  for (const event of events) {
    try {
      if (event.event_type !== 'automation.requested' || !event.client_id) {
        throw new Error('INVALID_OUTBOX_EVENT')
      }

      const payload = parsePayload(event.payload)
      if (!payload) throw new Error('INVALID_AUTOMATION_PAYLOAD')

      const { error: createError } = await client.rpc('create_automation_execution', {
        p_client_id: event.client_id,
        p_automation_id: payload.automationId,
        p_automation_version: payload.automationVersion,
        p_idempotency_key: event.idempotency_key,
        p_correlation_id: event.correlation_id,
        p_trigger_type: payload.triggerType,
        p_requested_by: payload.requestedBy,
        p_input: payload.input,
        p_approval_required: payload.approvalRequired,
        p_requested_approver: payload.requestedApprover,
        p_approval_reason: payload.approvalReason,
      })

      if (createError) throw new Error('EXECUTION_CREATION_FAILED')

      const { error: updateError } = await client
        .from('automation_outbox')
        .update({
          status: 'processed',
          processed_at: new Date().toISOString(),
          locked_at: null,
          last_error_code: null,
        })
        .eq('id', event.id)

      if (updateError) throw new Error('OUTBOX_ACK_FAILED')
      summary.dispatched += 1
    } catch (error) {
      const attempts = Math.max(1, Number(event.attempts) || 1)
      const deadLetter = attempts >= 8 || (
        error instanceof Error &&
        (error.message === 'INVALID_OUTBOX_EVENT' || error.message === 'INVALID_AUTOMATION_PAYLOAD')
      )
      const delayMs = Math.min(60 * 60 * 1000, 1_000 * 2 ** Math.min(attempts, 12))
      const { error: retryError } = await client
        .from('automation_outbox')
        .update({
          status: deadLetter ? 'dead_letter' : 'retry',
          available_at: new Date(Date.now() + delayMs).toISOString(),
          locked_at: null,
          last_error_code: deadLetter ? 'DISPATCH_DEAD_LETTER' : 'DISPATCH_RETRY',
        })
        .eq('id', event.id)

      if (retryError) {
        // The event remains recoverable through its processing lease; do not
        // report it as dead-lettered unless that state was persisted.
        summary.stateUpdateErrors += 1
      } else if (deadLetter) {
        summary.deadLettered += 1
      } else {
        summary.retried += 1
      }
    }
  }

  return NextResponse.json(summary, { status: 200 })
}
export async function GET(request: Request) {
  return POST(request)
}
