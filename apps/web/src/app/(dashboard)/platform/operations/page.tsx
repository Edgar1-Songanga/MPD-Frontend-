import { redirect } from 'next/navigation'
import { getPlatformAdminContext } from '@/lib/platform/auth'
import { OperationControlPanel } from '@/components/platform/operation-control-panel'

export default async function PlatformOperationsPage() {
  let context

  try {
    context = await getPlatformAdminContext()
  } catch {
    redirect('/unauthorized')
  }

  if (!context) redirect('/login')
  if (!context.permissions.has('platform.operations.read')) redirect('/unauthorized')

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-950">Controlo operacional</h1>
        <p className="mt-2 text-sm text-slate-600">
          Estado de operação dos serviços e módulos da plataforma.
        </p>
      </div>
      <OperationControlPanel canManage={context.permissions.has('platform.operations.manage')} />
    </section>
  )
}
