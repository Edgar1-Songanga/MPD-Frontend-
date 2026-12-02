import 'server-only'

import type { User } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'

export type PlatformRole = 'owner' | 'admin' | 'support' | 'auditor'

export interface PlatformAdminContext {
  user: User
  role: PlatformRole
  permissions: ReadonlySet<string>
}

export class PlatformAuthorizationError extends Error {
  constructor(
    public readonly status: 401 | 403,
    message: string
  ) {
    super(message)
    this.name = 'PlatformAuthorizationError'
  }
}

export async function getPlatformAdminContext(): Promise<PlatformAdminContext | null> {
  const supabase = await createClient()

  // getUser() verifies the identity with Supabase Auth. Do not authorize from
  // unverified cookie contents, user_metadata, or client-supplied role claims.
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError || !user) return null

  const { data: admin, error: adminError } = await supabase
    .from('platform_admins')
    .select('role, status')
    .eq('user_id', user.id)
    .maybeSingle()

  if (adminError) {
    throw new Error('Unable to verify platform administrator access')
  }

  if (!admin || admin.status !== 'active') {
    throw new PlatformAuthorizationError(403, 'No active platform administrator access')
  }

  const role = admin.role as PlatformRole
  if (!['owner', 'admin', 'support', 'auditor'].includes(role)) {
    throw new PlatformAuthorizationError(403, 'The platform administrator role is not recognised')
  }

  const { data: rows, error: permissionsError } = await supabase
    .from('platform_role_permissions')
    .select('permission_key')
    .eq('role', role)

  if (permissionsError) {
    throw new Error('Unable to load platform permissions')
  }

  return {
    user,
    role,
    permissions: new Set((rows ?? []).map((row) => row.permission_key)),
  }
}

export async function requirePlatformPermission(
  permission: string
): Promise<PlatformAdminContext> {
  const context = await getPlatformAdminContext()

  if (!context) {
    throw new PlatformAuthorizationError(401, 'Authentication required')
  }

  if (!context.permissions.has(permission)) {
    throw new PlatformAuthorizationError(403, 'Insufficient platform permissions')
  }

  return context
}
