import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'node:crypto'
import { requirePlatformPermission, PlatformAuthorizationError } from '@/lib/platform/auth'
import {
  requireClientOperatorAccess,
  ClientOperatorAuthorizationError,
} from '@/lib/client/operators'
import { assertSameOrigin } from '@/lib/platform/csrf'
import { createServiceClient } from '@/lib/supabase/service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request)
    const context = await requirePlatformPermission('automation.approve')
    const { id } = await params
    if (!uuidPattern.test(id)) {
      return NextResponse.json({ error: 'Invalid approval identifier' }, { status: 400 })
    }

    const body: unknown = await request.json()
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid approval decision' }, { status: 400 })
    }
    const decision = (body as Record<string, unknown>).decision
    if (decision !== 'approved' && decision !== 'rejected') {
      return NextResponse.json({ error: 'Decision must be approved or rejected' }, { status: 400 })
    }

    const service = createServiceClient() as any
    const { data: approval, error: approvalError } = await service
      .from('automation_approvals')
      .select('id, client_id, decision')
      .eq('id', id)
      .maybeSingle()

    if (approvalError) return NextResponse.json({ error: 'Unable to verify approval' }, { status: 503 })
    if (!approval) return NextResponse.json({ error: 'Approval not found' }, { status: 404 })
    if (approval.decision !== 'pending') {
      return NextResponse.json({ error: 'Approval has already been decided' }, { status: 409 })
    }

    await requireClientOperatorAccess(approval.client_id, 'operate')
    const correlationId = randomUUID()
    const { data, error } = await service.rpc('decide_automation_approval', {
      p_approval_id: id,
      p_decision: decision,
      p_actor_user_id: context.user.id,
      p_correlation_id: correlationId,
    })

    if (error) {
      if (error.code === '42501') {
        return NextResponse.json({ error: 'An active approval assignment is required' }, { status: 403 })
      }
      if (error.code === 'P0002') return NextResponse.json({ error: 'Approval not found' }, { status: 404 })
      return NextResponse.json({ error: 'Approval could not be decided or was already processed' }, { status: 409 })
    }

    return NextResponse.json({ ...data, correlationId })
  } catch (error) {
    if (error instanceof PlatformAuthorizationError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    if (error instanceof ClientOperatorAuthorizationError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    return NextResponse.json({ error: 'Automation approval is unavailable' }, { status: 503 })
  }
}
