import { redirect } from 'next/navigation'
import { getPlatformAdminContext } from '@/lib/platform/auth'
import { CompanySettingsForm } from '@/components/platform/company-settings-form'

export default async function PlatformCompanyPage() {
  let context

  try {
    context = await getPlatformAdminContext()
  } catch {
    redirect('/unauthorized')
  }

  if (!context) redirect('/login')
  if (!context.permissions.has('platform.company.read')) redirect('/unauthorized')

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-950">Configuração institucional</h1>
        <p className="mt-2 text-sm text-slate-600">
          Dados oficiais e parâmetros institucionais da plataforma.
        </p>
      </div>
      <CompanySettingsForm canEdit={context.permissions.has('platform.company.update')} />
    </section>
  )
}
