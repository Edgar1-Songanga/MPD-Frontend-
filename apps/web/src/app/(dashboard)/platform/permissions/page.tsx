import { redirect } from 'next/navigation'
import { getPlatformAdminContext } from '@/lib/platform/auth'
import { RolePermissionManager } from '@/components/platform/role-permission-manager'

export default async function PlatformPermissionsPage() {
  let context

  try {
    context = await getPlatformAdminContext()
  } catch {
    redirect('/unauthorized')
  }

  if (!context) redirect('/login')
  if (!context.permissions.has('platform.permissions.read')) redirect('/unauthorized')

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-950">Funções e permissões</h1>
        <p className="mt-2 text-sm text-slate-600">
          Consulta e configuração dos acessos atribuídos a cada função administrativa.
        </p>
      </div>
      <RolePermissionManager canManage={context.permissions.has('platform.permissions.manage')} />
    </section>
  )
}
