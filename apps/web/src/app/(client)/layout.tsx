import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import { getClientMembershipContext } from '@/lib/client/auth'
import { LogoutButton } from '@/components/platform/logout-button'

export const metadata: Metadata = {
  robots: { index: false, follow: false, noarchive: true },
}

export default async function ClientLayout({ children }: { children: ReactNode }) {
  let context
  try {
    context = await getClientMembershipContext()
  } catch {
    redirect('/client-unavailable')
  }

  if (!context) redirect('/login')
  if (context.workspaces.length === 0) redirect('/unauthorized')

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white px-6 py-5">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-slate-950">Magestade Pura Digital</p>
            <p className="mt-1 text-xs text-slate-500">Área reservada do cliente</p>
          </div>
          <div className="flex flex-col items-end">
            <p className="max-w-xs truncate text-xs text-slate-500">{context.user.email}</p>
            <div className="w-36"><LogoutButton /></div>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
    </div>
  )
}
