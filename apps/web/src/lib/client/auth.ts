import 'server-only'

import type { User, SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'

export type ClientRole = 'owner' | 'admin' | 'approver' | 'viewer'

export interface ClientWorkspace {
  id: string
  displayName: string
  slug: string
  status: string
  role: ClientRole
}

export interface ClientMembershipContext {
  user: User
  workspaces: ClientWorkspace[]
}

export class ClientPortalUnavailableError extends Error {
  constructor(message = 'O portal do cliente ainda não está disponível.') {
    super(message)
    this.name = 'ClientPortalUnavailableError'
  }
}

export async function getClientMembershipContext(): Promise<ClientMembershipContext | null> {
  const supabase = await createClient()
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError || !user) return null

  const client = supabase as unknown as SupabaseClient<any>
  const { data: memberships, error: membershipError } = await client
    .from('client_memberships')
    .select('client_id, role')
    .eq('user_id', user.id)
    .eq('status', 'active')

  if (membershipError) {
    throw new ClientPortalUnavailableError()
  }

  const rows = (memberships ?? []) as Array<{ client_id: string; role: ClientRole }>
  if (rows.length === 0) return { user, workspaces: [] }

  const { data: organizations, error: organizationError } = await client
    .from('client_organizations')
    .select('id, display_name, slug, status')
    .in('id', rows.map((row) => row.client_id))

  if (organizationError) {
    throw new ClientPortalUnavailableError()
  }

  const roleByClient = new Map(rows.map((row) => [row.client_id, row.role]))
  const workspaces = (organizations ?? []).map((organization: {
    id: string
    display_name: string
    slug: string
    status: string
  }) => ({
    id: organization.id,
    displayName: organization.display_name,
    slug: organization.slug,
    status: organization.status,
    role: roleByClient.get(organization.id) ?? 'viewer',
  }))

  return { user, workspaces }
}

export async function assertClientPortalEnabled(access: 'read' | 'write') {
  const service = createServiceClient() as unknown as SupabaseClient<any>
  const { data, error } = await service
    .from('platform_operation_controls')
    .select('operational_state, implementation_state, maintenance_message')
    .eq('operation_key', 'client_portal')
    .maybeSingle()

  if (error || !data) throw new ClientPortalUnavailableError()
  if (data.implementation_state !== 'available') throw new ClientPortalUnavailableError()
  if (data.operational_state === 'enabled') return data
  if (data.operational_state === 'read_only' && access === 'read') return data

  throw new ClientPortalUnavailableError(
    data.maintenance_message || 'O portal do cliente está temporariamente indisponível.'
  )
}
