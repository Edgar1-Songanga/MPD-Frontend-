import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getClientMembershipContext } from '@/lib/client/auth'

export async function GET(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError || !user) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  const { data: admin, error: adminError } = await supabase
    .from('platform_admins')
    .select('status')
    .eq('user_id', user.id)
    .maybeSingle()

  if (adminError) {
    return NextResponse.redirect(new URL('/unauthorized', request.url))
  }
  if (admin?.status === 'active') {
    return NextResponse.redirect(new URL('/', request.url))
  }

  try {
    const context = await getClientMembershipContext()
    if (context?.workspaces.length) {
      return NextResponse.redirect(new URL('/client', request.url))
    }
    return NextResponse.redirect(new URL('/unauthorized', request.url))
  } catch {
    return NextResponse.redirect(new URL('/client-unavailable', request.url))
  }
}
