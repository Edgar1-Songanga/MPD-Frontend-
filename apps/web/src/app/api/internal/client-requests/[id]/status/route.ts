import { NextRequest, NextResponse } from 'next/server'
import { assertSameOrigin } from '@/lib/platform/csrf'
import { getPlatformAdminContext } from '@/lib/platform/auth'
import { requireClientOperatorAccess } from '@/lib/client/operators'
import { createServiceClient } from '@/lib/supabase/service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const allowedStatuses = new Set([
  'triaged',
  'in_progress',
  'waiting_client',
  'awaiting_approval',
  'completed',
  'rejected',
  'cancelled',
])

type RouteContext = { params: Promise<{ id: string }> }

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    assertSameOrigin(request)
  } catch {
    return NextResponse.json({ error: 'A same-origin request is required' }, { status: 403 })
  }

  const { id } = await params
  if (!uuidPattern.test(id)) {
    return NextResponse.json({ error: 'A valid request identifier is required' }, { status: 400 })
  }

  const body: unknown = await request.json().catch(() => null)
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid request payload' }, { status: 400 })
  }

  const input = body as Record<string, unknown>
  const nextStatus = input.status
  const operatorNote = input.note ?? ''
  if (
    typeof nextStatus !== 'string' || !allowedStatuses.has(nextStatus) ||
    typeof operatorNote !== 'string' || operatorNote.length > 2000
  ) {
    return NextResponse.json({ error: 'Status or operator note is invalid' }, { status: 400 })
  }

  try {
    const context = await getPlatformAdminContext()
    if (!context) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })

    const service = createServiceClient() as any
    const { data: serviceRequest, error: requestError } = await service
      .from('client_service_requests')
      .select('id, client_id, status')
      .eq('id', id)
      .maybeSingle()

    if (requestError) return NextResponse.json({ error: 'Unable to verify service request' }, { status: 503 })
    if (!serviceRequest) return NextResponse.json({ error: 'Service request not found' }, { status: 404 })

    try {
      await requireClientOperatorAccess(serviceRequest.client_id, 'operate')
    } catch (error) {
      const status = error && typeof error === 'object' && 'status' in error
        ? Number((error as { status: unknown }).status)
        : 403
      return NextResponse.json({ error: 'No permission to operate this client request' }, { status: status === 401 ? 401 : 403 })
    }

    const correlationId = crypto.randomUUID()
    const { data, error } = await service.rpc('client_service_request_transition', {
      p_request_id: id,
      p_next_status: nextStatus,
      p_actor_user_id: context.user.id,
      p_operator_note: operatorNote.trim(),
      p_correlation_id: correlationId,
    })

    if (error) {
      return NextResponse.json(
        { error: 'The requested transition is not permitted or could not be applied' },
        { status: 409 }
      )
    }

    return NextResponse.json({ request: data, correlationId }, { status: 200 })
  } catch {
    return NextResponse.json({ error: 'Unable to update the service request' }, { status: 503 })
  }
}
