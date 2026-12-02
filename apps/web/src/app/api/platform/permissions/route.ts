import { NextRequest, NextResponse } from 'next/server'
import { requirePlatformPermission } from '@/lib/platform/auth'
import { assertSameOrigin } from '@/lib/platform/csrf'
import { assertPlatformOperation } from '@/lib/platform/operations'
import { platformApiError } from '@/lib/platform/api-error'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'

const configurableRoles = new Set(['admin', 'support', 'auditor'])

export async function GET() {
  try {
    await requirePlatformPermission('platform.permissions.read')
    await assertPlatformOperation('identity_access', 'read')
    const supabase = await createClient()

    const [{ data: permissions, error: permissionsError }, { data: assignments, error: assignmentsError }] =
      await Promise.all([
        supabase
          .from('platform_permissions')
          .select('permission_key, resource, action, description, is_sensitive')
          .order('resource')
          .order('action'),
        supabase
          .from('platform_role_permissions')
          .select('role, permission_key')
          .order('role'),
      ])

    if (permissionsError || assignmentsError) {
      throw new Error('Unable to load the platform permission catalogue')
    }

    return NextResponse.json({
      permissions: permissions ?? [],
      roleAssignments: assignments ?? [],
    })
  } catch (error) {
    return platformApiError(error)
  }
}

export async function PUT(request: NextRequest) {
  try {
    assertSameOrigin(request)
    const actor = await requirePlatformPermission('platform.permissions.manage')
    await assertPlatformOperation('identity_access', 'write')
    const body = await request.json().catch(() => null)
    const role = typeof body?.role === 'string' ? body.role : ''
    const permissionKeys = body?.permissionKeys

    if (!configurableRoles.has(role)) {
      return NextResponse.json(
        { error: 'Only admin, support and auditor roles can be configured' },
        { status: 400 }
      )
    }

    if (
      !Array.isArray(permissionKeys) ||
      permissionKeys.length === 0 ||
      permissionKeys.length > 100 ||
      permissionKeys.some((key: unknown) => typeof key !== 'string')
    ) {
      return NextResponse.json({ error: 'A valid permission list is required' }, { status: 400 })
    }

    const service = createServiceClient()
    const correlationId = crypto.randomUUID()
    const { error } = await service.rpc('platform_role_permissions_replace', {
      p_role: role,
      p_permission_keys: permissionKeys,
      p_actor_user_id: actor.user.id,
      p_correlation_id: correlationId,
    })

    if (error) throw new Error('The role permission update was rejected')
    return NextResponse.json({ role, permissionKeys, correlationId })
  } catch (error) {
    return platformApiError(error)
  }
}
