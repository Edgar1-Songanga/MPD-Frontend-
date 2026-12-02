import { redirect } from 'next/navigation'
import { getPlatformAdminContext } from '@/lib/platform/auth'
import { AdminManagement } from '@/components/platform/admin-management'

export default async function PlatformAdminsPage() {
  let context

  try {
    context = await getPlatformAdminContext()
  } catch {
    redirect('/unauthorized')
  }

  if (!context) redirect('/login')
  if (!context.permissions.has('platform.admins.read')) redirect('/unauthorized')

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-950">Administração e acessos</h1>
        <p className="mt-2 text-sm text-slate-600">
          Gestão de contas administrativas, funções e estado de acesso.
        </p>
      </div>
      <AdminManagement
        canCreate={context.permissions.has('platform.admins.create')}
        canUpdate={context.permissions.has('platform.admins.update')}
        canDelete={context.permissions.has('platform.admins.delete')}
      />
    </section>
  )
}
