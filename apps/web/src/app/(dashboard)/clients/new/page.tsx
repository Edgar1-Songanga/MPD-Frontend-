import { redirect } from 'next/navigation'
import { getPlatformAdminContext } from '@/lib/platform/auth'
import { createClient } from '@/lib/supabase/server'
import { ClientOnboardingForm } from '@/components/client/client-onboarding-form'

export const dynamic = 'force-dynamic'

export default async function NewClientPage() {
  const context = await getPlatformAdminContext()
  if (!context) redirect('/unauthorized')
  if (!context.permissions.has('clients.manage')) redirect('/unauthorized')

  const supabase = await createClient() as any
  const { data: services, error } = await supabase
    .from('service_catalog')
    .select('service_key, display_name, availability')
    .order('display_name')

  return (
    <section className="mx-auto max-w-5xl space-y-6">
      <div>
        <p className="text-sm font-medium text-slate-500">Operação de serviços</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Novo cliente</h1>
        <p className="mt-2 text-sm text-slate-600">Regista a organização e prepara o contrato. A activação depende da confirmação da assinatura e da disponibilidade operacional dos serviços.</p>
      </div>
      {error ? (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">Não foi possível carregar o catálogo de serviços.</p>
      ) : (
        <ClientOnboardingForm services={services ?? []} />
      )}
    </section>
  )
}
