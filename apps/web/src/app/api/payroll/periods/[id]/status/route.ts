import { NextRequest, NextResponse } from 'next/server'
import { getPlatformAdminContext } from '@/lib/platform/auth'
import { requireClientOperatorAccess, ClientOperatorAuthorizationError, assertClientOperationEnabled, ClientOperationUnavailableError } from '@/lib/client/operators'
import { assertSameOrigin } from '@/lib/platform/csrf'
import { createServiceClient } from '@/lib/supabase/service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const allowedStatuses = new Set(['draft','review','approved','cancelled'])

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request)
    const context = await getPlatformAdminContext()
    if (!context) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })

    const { id } = await params
    if (!uuidPattern.test(id)) return NextResponse.json({ error: 'A valid payroll period identifier is required' }, { status: 400 })

    const body: unknown = await request.json().catch(() => null)
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid payroll transition payload' }, { status: 400 })
    }
    const nextStatus = (body as Record<string, unknown>).status
    if (typeof nextStatus !== 'string' || !allowedStatuses.has(nextStatus)) {
      return NextResponse.json({ error: 'Payroll status is invalid' }, { status: 400 })
    }

    const service = createServiceClient() as any
    const { data: period, error: periodError } = await service
      .from('client_payroll_periods')
      .select('id, client_id')
      .eq('id', id)
      .maybeSingle()

    if (periodError) return NextResponse.json({ error: 'Unable to verify payroll period' }, { status: 503 })
    if (!period) return NextResponse.json({ error: 'Payroll period not found' }, { status: 404 })

    await requireClientOperatorAccess(period.client_id, 'operate')
    await assertClientOperationEnabled('payroll', 'write')

    const correlationId = crypto.randomUUID()
    const { data, error } = await service.rpc('client_payroll_period_transition', {
      p_period_id: id,
      p_next_status: nextStatus,
      p_actor_user_id: context.user.id,
      p_correlation_id: correlationId,
    })

    if (error) {
      return NextResponse.json(
        { error: 'The payroll transition is not permitted or could not be applied' },
        { status: 409 }
      )
    }

    return NextResponse.json({ period: data, correlationId })
  } catch (error) {
    if (error instanceof ClientOperatorAuthorizationError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    if (error instanceof ClientOperationUnavailableError) {
      return NextResponse.json({ error: error.message }, { status: 503 })
    }
    return NextResponse.json({ error: 'Payroll transition is unavailable' }, { status: 503 })
  }
}
