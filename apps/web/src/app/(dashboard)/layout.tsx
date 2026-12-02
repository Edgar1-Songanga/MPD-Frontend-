import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getPlatformAdminContext } from '@/lib/platform/auth'
import { LogoutButton } from '@/components/platform/logout-button'

export const metadata: Metadata = {
  robots: { index: false, follow: false, noarchive: true },
}

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode
}) {
  let context

  try {
    context = await getPlatformAdminContext()
  } catch {
    redirect('/unauthorized')
  }

  if (!context) redirect('/login')
  if (!context.permissions.has('platform.dashboard.read')) redirect('/unauthorized')

  return (
    <div className="flex min-h-screen bg-slate-50">
      <aside className="flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white">
        <div className="border-b border-slate-200 p-6">
          <h2 className="text-lg font-semibold text-slate-950">Magestade Pura Digital</h2>
          <p className="mt-1 text-xs text-slate-500">Centro de controlo</p>
        </div>
        <nav aria-label="Navegação principal" className="flex-1 space-y-1 p-4">
          <Link href="/" className="block rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
            Visão geral
          </Link>
          <Link href="/notifications" className="block rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
            Notificações
          </Link>
          {context.permissions.has('platform.company.read') && (
            <Link href="/platform/company" className="block rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
              Configuração institucional
            </Link>
          )}
          {context.permissions.has('platform.admins.read') && (
            <Link href="/platform/admins" className="block rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
              Administração e acessos
            </Link>
          )}
          {context.permissions.has('platform.permissions.read') && (
            <Link href="/platform/permissions" className="block rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
              Funções e permissões
            </Link>
          )}
          {context.permissions.has('platform.audit.read') && (
            <Link href="/platform/audit" className="block rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
              Registo de auditoria
            </Link>
          )}
          {context.permissions.has('clients.read') && (
            <>
              <div className="my-3 border-t border-slate-200" />
              <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                Serviços a clientes
              </p>
              <Link href="/clients" className="block rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
                Clientes e operações
              </Link>
              <Link href="/clients/requests" className="block rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
                Fila de pedidos
              </Link>
            </>
          )}
          {context.permissions.has('platform.operations.read') && (
            <>
              <div className="my-3 border-t border-slate-200" />
              <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                Operações
              </p>
              <Link href="/platform/operations" className="block rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
                Controlo operacional
              </Link>
              {context.permissions.has('automation.read') && (
                <Link href="/platform/automation" className="block rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
                  Automação
                </Link>
              )}
            </>
          )}
        </nav>
        <div className="border-t border-slate-200 p-4">
          <p className="truncate text-xs text-slate-600">{context.user.email}</p>
          <p className="mt-1 text-xs font-medium uppercase tracking-wide text-slate-500">
            {context.role}
          </p>
          <LogoutButton />
        </div>
      </aside>
      <main className="min-w-0 flex-1 overflow-auto">
        <div className="p-6 md:p-8">{children}</div>
      </main>
    </div>
  )
}
