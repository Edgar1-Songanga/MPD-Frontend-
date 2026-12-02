import { NextRequest, NextResponse } from 'next/server'
import { requirePlatformPermission } from '@/lib/platform/auth'
import { assertSameOrigin } from '@/lib/platform/csrf'
import { createServiceClient } from '@/lib/supabase/service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ id: string }> }
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    assertSameOrigin(request)
    const actor = await requirePlatformPermission('clients.manage')
    const { id } = await params
    if (!uuidPattern.test(id)) {
      return NextResponse.json({ error: 'A valid contract identifier is required' }, { status: 400 })
    }

    const body: unknown = await request.json().catch(() => null)
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid activation payload' }, { status: 400 })
    }

    const input = body as Record<string, unknown>
    const signedAt = input.signedAt
    const signatureReference = typeof input.signatureReference === 'string'
      ? input.signatureReference.trim()
      : ''

    if (
      typeof signedAt !== 'string' || Number.isNaN(Date.parse(signedAt)) ||
      signatureReference.length < 1 || signatureReference.length > 500
    ) {
      return NextResponse.json({ error: 'A valid signature date and evidence reference are required' }, { status: 400 })
    }

    const correlationId = crypto.randomUUID()
    const service = createServiceClient() as any
    const { data, error } = await service.rpc('platform_client_activate_contract', {
      p_contract_id: id,
      p_actor_user_id: actor.user.id,
      p_signed_at: signedAt,
      p_signature_reference: signatureReference,
      p_correlation_id: correlationId,
    })

    if (error) {
      return NextResponse.json({ error: 'Contract activation was rejected' }, { status: 409 })
    }

    return NextResponse.json({ activation: data, correlationId })
  } catch (error) {
    const status = error && typeof error === 'object' && 'status' in error
      ? Number((error as { status: unknown }).status)
      : 503
    return NextResponse.json(
      { error: status === 401 ? 'Authentication required' : status === 403 ? 'Client management permission required' : 'Unable to activate contract' },
      { status: status === 401 || status === 403 ? status : 503 }
    )
  }
}
