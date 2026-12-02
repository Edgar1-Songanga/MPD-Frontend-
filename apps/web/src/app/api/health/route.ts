import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/service'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const service = createServiceClient()
    const { error } = await service
      .from('platform_admins')
      .select('user_id')
      .limit(1)

    if (error) throw error

    return NextResponse.json(
      {
        status: 'ok',
        checks: { application: 'ok', database: 'ok' },
        timestamp: new Date().toISOString(),
        service: 'magestade-web',
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch {
    return NextResponse.json(
      {
        status: 'degraded',
        checks: { application: 'ok', database: 'unavailable' },
        timestamp: new Date().toISOString(),
        service: 'magestade-web',
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
