import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { assertSameOrigin } from '@/lib/platform/csrf'
import {
  assertClientPortalEnabled,
  getClientMembershipContext,
} from '@/lib/client/auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const requestTypePattern = /^[a-z][a-z0-9_.-]{1,79}$/

export async function GET(request: Request) {
  try {
    const context = await getClientMembershipContext()
    if (!context) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })

    const clientId = new URL(request.url).searchParams.get('clientId')
    if (!clientId || !context.workspaces.some((workspace) => workspace.id === clientId)) {
      return NextResponse.json({ error: 'Client workspace access denied' }, { status: 403 })
    }

    await assertClientPortalEnabled('read')
    const supabase = await createClient() as unknown as SupabaseClient<any>
    const { data, error } = await supabase
      .from('client_service_requests')
      .select('id, client_id, request_type, title, description, status, created_at, updated_at')
      .eq('client_id', clientId)
      .order('created_at', { ascending: false })
      .limit(100)

    if (error) return NextResponse.json({ error: 'Unable to load service requests' }, { status: 503 })
    return NextResponse.json({ requests: data ?? [] })
  } catch {
    return NextResponse.json({ error: 'Client portal is unavailable' }, { status: 503 })
  }
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request)
  } catch {
    return NextResponse.json({ error: 'A same-origin request is required' }, { status: 403 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 })
  }

  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid request payload' }, { status: 400 })
  }

  const input = body as Record<string, unknown>
  const clientId = input.clientId
  const contractServiceId = input.contractServiceId
  const requestType = input.requestType
  const idempotencyKey = input.idempotencyKey
  const title = input.title
  const description = input.description ?? ''

  if (
    typeof clientId !== 'string' || !uuidPattern.test(clientId) ||
    typeof contractServiceId !== 'string' || !uuidPattern.test(contractServiceId) ||
    typeof requestType !== 'string' || !requestTypePattern.test(requestType) ||
    typeof idempotencyKey !== 'string' || idempotencyKey.trim().length < 1 || idempotencyKey.length > 200 ||
    typeof title !== 'string' || title.trim().length < 3 || title.length > 180 ||
    typeof description !== 'string' || description.length > 10000
  ) {
    return NextResponse.json({ error: 'Request fields are invalid' }, { status: 400 })
  }

  try {
    const context = await getClientMembershipContext()
    if (!context) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })

    const membership = context.workspaces.find((workspace) => workspace.id === clientId)
    if (!membership || !['owner', 'admin', 'approver'].includes(membership.role)) {
      return NextResponse.json({ error: 'Client workspace access denied' }, { status: 403 })
    }

    await assertClientPortalEnabled('write')
    const supabase = await createClient() as unknown as SupabaseClient<any>
    const { data, error } = await supabase
      .from('client_service_requests')
      .insert({
        client_id: clientId,
        contract_service_id: contractServiceId,
        requested_by: context.user.id,
        request_type: requestType,
        idempotency_key: idempotencyKey.trim(),
        title: title.trim(),
        description,
      })
      .select('id, client_id, request_type, title, status, created_at')
      .single()

    if (error?.code === '23505') {
      return NextResponse.json({ error: 'This request was already submitted' }, { status: 409 })
    }
    if (error) {
      return NextResponse.json({ error: 'The service request could not be submitted' }, { status: 422 })
    }

    return NextResponse.json({ request: data }, { status: 201 })
  } catch {
    return NextResponse.json({ error: 'Client portal is unavailable' }, { status: 503 })
  }
}
