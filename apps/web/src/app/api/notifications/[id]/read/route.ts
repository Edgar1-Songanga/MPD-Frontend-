import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { assertSameOrigin } from '@/lib/platform/csrf'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

type RouteContext = { params: Promise<{ id: string }> }

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    assertSameOrigin(request)
  } catch {
    return NextResponse.json({ error: 'A same-origin request is required' }, { status: 403 })
  }

  const { id } = await params
  if (!uuidPattern.test(id)) {
    return NextResponse.json({ error: 'A valid notification identifier is required' }, { status: 400 })
  }

  try {
    const supabase = await createClient() as any
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })

    const { data, error } = await supabase
      .from('client_notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('id', id)
      .eq('recipient_user_id', user.id)
      .select('id, read_at')
      .maybeSingle()

    if (error) return NextResponse.json({ error: 'Unable to update notification' }, { status: 503 })
    if (!data) return NextResponse.json({ error: 'Notification not found' }, { status: 404 })
    return NextResponse.json({ notification: data })
  } catch {
    return NextResponse.json({ error: 'Notification service is unavailable' }, { status: 503 })
  }
}
