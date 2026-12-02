import { NextRequest, NextResponse } from 'next/server'
import { requirePlatformPermission } from '@/lib/platform/auth'
import { assertSameOrigin } from '@/lib/platform/csrf'
import { platformApiError } from '@/lib/platform/api-error'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'

const allowedStates = new Set(['enabled', 'read_only', 'maintenance', 'disabled'])

export async function GET() {
  try {
    // The control plane must remain reachable even when the platform_operations
    // switch itself is disabled; otherwise an administrator could not recover it.
    await requirePlatformPermission('platform.operations.read')
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('platform_operation_controls')
      .select('operation_key, display_name, description, operational_state, implementation_state, is_critical, maintenance_message, updated_by, updated_at')
      .order('is_critical', { ascending: false })
      .order('display_name')

    if (error) throw new Error('Unable to load operation controls')
    return NextResponse.json({ operations: data ?? [] })
  } catch (error) {
    return platformApiError(error)
  }
}

export async function PUT(request: NextRequest) {
  try {
    assertSameOrigin(request)
    // Keep the recovery path independent of the switch being modified.
    await requirePlatformPermission('platform.operations.manage')
    const body = await request.json().catch(() => null)
    const operationKey = typeof body?.operationKey === 'string' ? body.operationKey : ''
    const state = typeof body?.state === 'string' ? body.state : ''
    const message = typeof body?.maintenanceMessage === 'string'
      ? body.maintenanceMessage.trim().slice(0, 500)
      : null

    if (!/^[a-z][a-z0-9_]{1,63}$/.test(operationKey) || !allowedStates.has(state)) {
      return NextResponse.json({ error: 'Invalid operation or state' }, { status: 400 })
    }

    const service = createServiceClient()
    const correlationId = crypto.randomUUID()
    const { error } = await service.rpc('platform_operation_set', {
      p_operation_key: operationKey,
      p_operational_state: state,
      p_maintenance_message: message ?? '',
      p_actor_user_id: (await requirePlatformPermission('platform.operations.manage')).user.id,
      p_correlation_id: correlationId,
    })

    if (error) throw new Error('The operation state change was rejected')
    return NextResponse.json({ operationKey, state, correlationId })
  } catch (error) {
    return platformApiError(error)
  }
}
