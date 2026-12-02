import { NextRequest, NextResponse } from 'next/server'
import { requirePlatformPermission } from '@/lib/platform/auth'
import { assertPlatformOperation } from '@/lib/platform/operations'
import { platformApiError } from '@/lib/platform/api-error'
import { createClient } from '@/lib/supabase/server'

export async function GET(request: NextRequest) {
  try {
    await requirePlatformPermission('platform.audit.read')
    await assertPlatformOperation('audit_logging', 'read')
    const requestedLimit = Number(request.nextUrl.searchParams.get('limit') ?? '50')
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(Math.max(Math.trunc(requestedLimit), 1), 100)
      : 50

    const supabase = await createClient()
    const { data, error } = await supabase
      .from('platform_audit_logs')
      .select('id, actor_user_id, action, resource_type, resource_id, outcome, metadata, correlation_id, created_at')
      .order('created_at', { ascending: false })
      .limit(limit)

    if (error) throw new Error('Unable to load platform audit records')
    return NextResponse.json({ events: data ?? [] })
  } catch (error) {
    return platformApiError(error)
  }
}
