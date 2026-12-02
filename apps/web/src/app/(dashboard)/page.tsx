import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getPlatformAdminContext } from '@/lib/platform/auth'

export default async function DashboardPage() {
  let context
  try {
    context = await getPlatformAdminContext()
  } catch {
    redirect('/unauthorized')
  }

  if (!context) redirect('/login')

  const cards = [
    {
      title: 'Configuração institucional',
      description: 'Consultar e actualizar os dados oficiais da entidade.',
      href: '/platform/company',
      permission: 'platform.company.read',
    },
    {
      title: 'Administração e acessos',
      description: 'Convidar administradores, alterar funções e suspender acessos.',
      href: '/platform/admins',
      permission: 'platform.admins.read',
    },
    {
      title: 'Funções e permissões',
      description: 'Consultar e configurar as permissões de cada função.',
      href: '/platform/permissions',
      permission: 'platform.permissions.read',
    },
    {
      title: 'Registo de auditoria',
      description: 'Consultar as alterações administrativas e operações registadas.',
      href: '/platform/audit',
      permission: 'platform.audit.read',
    },
    {
      title: 'Controlo operacional',
      description: 'Consultar o estado dos serviços e controlar módulos validados.',
      href: '/platform/operations',
      permission: 'platform.operations.read',
    },
  ]

  return (
    <section className="space-y-8">
      <div>
        <p className="text-sm font-medium text-slate-500">Centro de controlo</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
          Visão geral
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">
          A sessão foi validada e as permissões administrativas foram carregadas
          a partir da base de dados.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Conta autenticada</p>
          <p className="mt-3 break-all text-sm font-semibold text-slate-900">{context.user.email}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Função activa</p>
          <p className="mt-3 text-lg font-semibold capitalize text-slate-900">{context.role === 'owner' ? 'Super Admin' : context.role === 'admin' ? 'Administrador' : context.role === 'support' ? 'Suporte' : 'Auditor'}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Permissões atribuídas</p>
          <p className="mt-3 text-2xl font-semibold tabular-nums text-slate-900">{context.permissions.size}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Estado de acesso</p>
          <p className="mt-3 text-lg font-semibold text-emerald-700">Activo</p>
        </div>
      </div>

      <div>
        <h2 className="text-lg font-semibold text-slate-950">Controlos disponíveis</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {cards.filter((card) => context.permissions.has(card.permission)).map((card) => (
            <Link
              key={card.href}
              href={card.href}
              className="rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-400"
            >
              <h3 className="font-semibold text-slate-900">{card.title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{card.description}</p>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}
