import { NextRequest, NextResponse } from 'next/server'
import { getPlatformAdminContext } from '@/lib/platform/auth'
import { requireClientOperatorAccess, ClientOperatorAuthorizationError, assertClientOperationEnabled, ClientOperationUnavailableError } from '@/lib/client/operators'
import { assertSameOrigin } from '@/lib/platform/csrf'
import { createServiceClient } from '@/lib/supabase/service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request)
    const context = await getPlatformAdminContext()
    if (!context) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    const { id } = await params
    if (!uuidPattern.test(id)) return NextResponse.json({ error: 'A valid enrolment identifier is required' }, { status: 400 })

    const body: unknown = await request.json().catch(() => null)
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return NextResponse.json({ error: 'Invalid enrolment transition' }, { status: 400 })
    const input = body as Record<string, unknown>
    const status = input.status
    const progress = input.progressPercent
    if (
      typeof status !== 'string' ||
      !['enrolled','in_progress','completed','withdrawn'].includes(status) ||
      typeof progress !== 'number' || !Number.isFinite(progress) ||
      progress < 0 || progress > 100
    ) return NextResponse.json({ error: 'Invalid enrolment status or progress' }, { status: 400 })

    const service = createServiceClient() as any
    const { data: enrolment, error: enrolmentError } = await service
      .from('client_training_enrollments').select('id, client_id').eq('id', id).maybeSingle()
    if (enrolmentError) return NextResponse.json({ error: 'Unable to verify enrolment' }, { status: 503 })
    if (!enrolment) return NextResponse.json({ error: 'Enrolment not found' }, { status: 404 })

    await requireClientOperatorAccess(enrolment.client_id, 'operate')
    await assertClientOperationEnabled('academy', 'write')

    const correlationId = crypto.randomUUID()
    const { data, error } = await service.rpc('client_training_enrollment_transition', {
      p_enrollment_id: id,
      p_next_status: status,
      p_progress_percent: progress,
      p_actor_user_id: context.user.id,
      p_correlation_id: correlationId,
    })
    if (error) return NextResponse.json({ error: 'Enrolment transition is not permitted or could not be applied' }, { status: 409 })
    return NextResponse.json({ enrolment: data, correlationId })
  } catch (error) {
    if (error instanceof ClientOperatorAuthorizationError) return NextResponse.json({ error: error.message }, { status: error.status })
    if (error instanceof ClientOperationUnavailableError) return NextResponse.json({ error: error.message }, { status: 503 })
    return NextResponse.json({ error: 'Enrolment transition is unavailable' }, { status: 503 })
  }
}
