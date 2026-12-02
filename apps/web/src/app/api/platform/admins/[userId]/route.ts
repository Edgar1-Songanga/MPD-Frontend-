import { NextRequest, NextResponse } from 'next/server'
import { requirePlatformPermission } from '@/lib/platform/auth'
import { assertSameOrigin } from '@/lib/platform/csrf'
import { assertPlatformOperation } from '@/lib/platform/operations'
import { platformApiError } from '@/lib/platform/api-error'
import { createServiceClient } from '@/lib/supabase/service'

const allowedRoles = new Set(['owner', 'admin', 'support', 'auditor'])
const allowedStatuses = new Set(['active', 'suspended'])
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

type RouteContext = {
  params: Promise<{ userId: string }>
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    assertSameOrigin(request)
    const actor = await requirePlatformPermission('platform.admins.update')
    await assertPlatformOperation('administrator_management', 'write')
    const { userId } = await context.params

    if (!uuidPattern.test(userId)) {
      return NextResponse.json({ error: 'Invalid administrator identifier' }, { status: 400 })
    }

    const body = await request.json().catch(() => null)
    const role = typeof body?.role === 'string' ? body.role : ''
    const status = typeof body?.status === 'string' ? body.status : ''

    if (!allowedRoles.has(role) || !allowedStatuses.has(status)) {
      return NextResponse.json({ error: 'Invalid role or status' }, { status: 400 })
    }

    const service = createServiceClient()
    const correlationId = crypto.randomUUID()
    const { error } = await service.rpc('platform_admin_update', {
      p_user_id: userId,
      p_role: role,
      p_status: status,
      p_actor_user_id: actor.user.id,
      p_correlation_id: correlationId,
    })

    if (error) throw new Error('The administrator change was rejected')
    return NextResponse.json({ userId, role, status, correlationId })
  } catch (error) {
    return platformApiError(error)
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    assertSameOrigin(request)
    const actor = await requirePlatformPermission('platform.admins.delete')
    await assertPlatformOperation('administrator_management', 'write')
    const { userId } = await context.params

    if (!uuidPattern.test(userId)) {
      return NextResponse.json({ error: 'Invalid administrator identifier' }, { status: 400 })
    }

    const service = createServiceClient()
    const correlationId = crypto.randomUUID()
    const { error } = await service.rpc('platform_admin_delete', {
      p_user_id: userId,
      p_actor_user_id: actor.user.id,
      p_correlation_id: correlationId,
    })

    if (error) throw new Error('The administrator access removal was rejected')
    return NextResponse.json({ userId, revoked: true, correlationId })
  } catch (error) {
    return platformApiError(error)
  }
}
