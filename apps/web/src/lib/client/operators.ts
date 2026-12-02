import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { getPlatformAdminContext } from '@/lib/platform/auth'
import { createServiceClient } from '@/lib/supabase/service'

export class ClientOperatorAuthorizationError extends Error {
  constructor(
    public readonly status: 401 | 403 | 404,
    message: string
  ) {
    super(message)
    this.name = 'ClientOperatorAuthorizationError'
  }
}

export type ClientOperatorAccess = 'read' | 'operate'

export async function requireClientOperatorAccess(
  clientId: string,
  requiredAccess: ClientOperatorAccess
) {
  const context = await getPlatformAdminContext()
  if (!context) {
    throw new ClientOperatorAuthorizationError(401, 'Authentication required')
  }

  const service = createServiceClient() as unknown as SupabaseClient<any>
  const { data: organization, error: organizationError } = await service
    .from('client_organizations')
    .select('id, status')
    .eq('id', clientId)
    .maybeSingle()

  if (organizationError) {
    throw new Error('Unable to verify client workspace')
  }
  if (!organization || !['active', 'onboarding'].includes(organization.status)) {
    throw new ClientOperatorAuthorizationError(404, 'Available client workspace not found')
  }

  if (context.permissions.has('clients.manage')) {
    return { user: context.user, clientId, accessLevel: 'global' as const }
  }

  if (organization.status !== 'active') {
    throw new ClientOperatorAuthorizationError(404, 'Client workspace is not yet active')
  }

  const { data: assignment, error: assignmentError } = await service
    .from('client_operator_assignments')
    .select('access_level')
    .eq('client_id', clientId)
    .eq('operator_user_id', context.user.id)
    .eq('status', 'active')
    .maybeSingle()

  if (assignmentError) {
    throw new Error('Unable to verify client operator assignment')
  }

  const level = assignment?.access_level
  const allowed =
    requiredAccess === 'read'
      ? ['read', 'operate', 'approve'].includes(level)
      : ['operate', 'approve'].includes(level)

  if (!allowed) {
    throw new ClientOperatorAuthorizationError(403, 'No active assignment for this client operation')
  }

  return {
    user: context.user,
    clientId,
    accessLevel: level as 'read' | 'operate' | 'approve',
  }
}

export class ClientOperationUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ClientOperationUnavailableError'
  }
}

export async function assertClientOperationEnabled(
  operationKey: string,
  access: 'read' | 'write'
) {
  const service = createServiceClient() as unknown as SupabaseClient<any>
  const { data, error } = await service
    .from('platform_operation_controls')
    .select('operational_state, implementation_state, maintenance_message')
    .eq('operation_key', operationKey)
    .maybeSingle()

  if (error || !data) {
    throw new ClientOperationUnavailableError('This operation is not registered or available')
  }
  if (data.implementation_state !== 'available') {
    throw new ClientOperationUnavailableError('This operation is not yet validated')
  }
  if (data.operational_state === 'enabled') return data
  if (data.operational_state === 'read_only' && access === 'read') return data
  throw new ClientOperationUnavailableError(
    data.maintenance_message || 'This operation is currently unavailable'
  )
}
