import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import { getPlatformAdminContext } from '@/lib/platform/auth'

type Props = {
  children: ReactNode
  params: Promise<{ id: string }>
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const platformCompanyId = '00000000-0000-4000-8000-000000000001'

export default async function WorkspaceLayout({ children, params }: Props) {
  const { id } = await params
  if (!uuidPattern.test(id) || id !== platformCompanyId) redirect('/unauthorized')

  let context
  try {
    context = await getPlatformAdminContext()
  } catch {
    redirect('/unauthorized')
  }
  if (!context) redirect('/login')
  if (!context.permissions.has('platform.dashboard.read')) redirect('/unauthorized')

  return <div data-workspace-id={id}>{children}</div>
}
