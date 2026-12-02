import 'server-only'

import type { PermissionRepository } from '@magestade/core'
import { createClient } from '@/lib/supabase/server'

/**
 * Request-scoped permission adapter.
 * Supabase RLS ensures this adapter can only inspect the signed-in user's
 * own administrator row unless the caller has an explicit directory grant.
 */
export class SupabasePermissionRepository implements PermissionRepository {
  async hasPermission(userId: string, permissionKey: string): Promise<boolean> {
    const supabase = await createClient()
    const { data: admin, error: adminError } = await supabase
      .from('platform_admins')
      .select('role, status')
      .eq('user_id', userId)
      .maybeSingle()

    if (adminError) throw new Error('Unable to resolve administrator role')
    if (!admin || admin.status !== 'active') return false

    const { data: permission, error: permissionError } = await supabase
      .from('platform_role_permissions')
      .select('permission_key')
      .eq('role', admin.role)
      .eq('permission_key', permissionKey)
      .maybeSingle()

    if (permissionError) throw new Error('Unable to resolve platform permission')
    return Boolean(permission)
  }

  async hasRole(userId: string, role: string): Promise<boolean> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('platform_admins')
      .select('role, status')
      .eq('user_id', userId)
      .maybeSingle()

    if (error) throw new Error('Unable to resolve administrator role')
    return data?.status === 'active' && data.role === role
  }
}
