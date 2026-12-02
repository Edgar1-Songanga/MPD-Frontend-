import { redirect } from 'next/navigation'
import { getPlatformAdminContext } from '@/lib/platform/auth'
import { AuditLogViewer } from '@/components/platform/audit-log-viewer'

export default async function PlatformAuditPage() {
  let context

  try {
    context = await getPlatformAdminContext()
  } catch {
    redirect('/unauthorized')
  }

  if (!context) redirect('/login')
  if (!context.permissions.has('platform.audit.read')) redirect('/unauthorized')

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-950">Registo de auditoria</h1>
        <p className="mt-2 text-sm text-slate-600">
          Histórico das operações administrativas e alterações de permissões.
        </p>
      </div>
      <AuditLogViewer />
    </section>
  )
}
