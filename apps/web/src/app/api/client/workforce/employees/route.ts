import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import {
  assertClientPortalEnabled,
  getClientMembershipContext,
} from '@/lib/client/auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function GET(request: Request) {
  try {
    const context = await getClientMembershipContext()
    if (!context) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })

    const clientId = new URL(request.url).searchParams.get('clientId')
    if (!clientId || !uuidPattern.test(clientId)) {
      return NextResponse.json({ error: 'A valid clientId is required' }, { status: 400 })
    }

    const membership = context.workspaces.find((workspace) => workspace.id === clientId)
    // Workforce records are read-only for all active client members, including viewers.
    // The database RLS policy independently enforces the tenant and module boundary.
    if (!membership) {
      return NextResponse.json({ error: 'Client workforce access denied' }, { status: 403 })
    }

    await assertClientPortalEnabled('read')
    const supabase = await createClient() as unknown as SupabaseClient<any>
    const { data, error } = await supabase
      .from('client_employees')
      .select('id, employee_number, first_name, last_name, department, job_title, start_date, end_date, employment_status')
      .eq('client_id', clientId)
      .order('last_name', { ascending: true })
      .order('first_name', { ascending: true })
      .limit(500)

    if (error) return NextResponse.json({ error: 'Unable to load client workforce records' }, { status: 503 })
    return NextResponse.json({ employees: data ?? [] })
  } catch {
    return NextResponse.json({ error: 'Client workforce view is unavailable' }, { status: 503 })
  }
}
