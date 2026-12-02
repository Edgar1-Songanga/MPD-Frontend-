import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getPlatformAdminContext } from '@/lib/platform/auth'
import { requireClientOperatorAccess } from '@/lib/client/operators'
import { ContractActivationForm } from '@/components/client/contract-activation-form'

type Props = { params: Promise<{ id: string }> }

export const dynamic = 'force-dynamic'

export default async function ClientDetailPage({ params }: Props) {
  const { id: clientId } = await params
  const context = await getPlatformAdminContext()
  if (!context) redirect('/unauthorized')

  try {
    await requireClientOperatorAccess(clientId, 'read')
  } catch {
    redirect('/unauthorized')
  }

  const supabase = await createClient() as any
  const [{ data: client, error: clientError }, { data: contracts, error: contractsError }] =
    await Promise.all([
      supabase
        .from('client_organizations')
        .select('id, legal_name, display_name, slug, country_code, timezone, status, created_at')
        .eq('id', clientId)
        .maybeSingle(),
      supabase
        .from('service_contracts')
        .select('id, contract_number, status, starts_at, ends_at, signed_at, signature_reference')
        .eq('client_id', clientId)
        .order('created_at', { ascending: false }),
    ])

  if (clientError || contractsError || !client) {
    return <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">Não foi possível carregar a organização cliente.</p>
  }

  const contractIds = (contracts ?? []).map((contract: any) => contract.id)
  const [{ data: contractServices }, { data: catalogue }] = await Promise.all([
    contractIds.length
      ? supabase.from('contract_services').select('id, contract_id, service_key, status').in('contract_id', contractIds)
      : Promise.resolve({ data: [] }),
    supabase.from('service_catalog').select('service_key, display_name, availability'),
  ])
  const serviceByKey = new Map<string, any>((catalogue ?? []).map((service: any) => [service.service_key, service]))
  const servicesByContract = new Map<string, any[]>()
  for (const item of contractServices ?? []) {
    const items = servicesByContract.get(item.contract_id) ?? []
    items.push(item)
    servicesByContract.set(item.contract_id, items)
  }

  const canManage = context.permissions.has('clients.manage')

  return (
    <section className="mx-auto max-w-6xl space-y-7">
      <div>
        <Link href="/clients" className="text-sm text-slate-500 hover:text-slate-900">← Clientes</Link>
        <p className="mt-4 text-sm font-medium text-slate-500">Organização cliente</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">{client.display_name}</h1>
        <p className="mt-2 text-sm text-slate-600">{client.legal_name} · {client.country_code} · {client.timezone}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <article className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs text-slate-500">Estado</p>
          <p className="mt-2 text-lg font-semibold text-slate-950">{client.status}</p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs text-slate-500">Contratos</p>
          <p className="mt-2 text-lg font-semibold text-slate-950">{(contracts ?? []).length}</p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs text-slate-500">Identificador</p>
          <p className="mt-2 truncate text-lg font-semibold text-slate-950">{client.slug}</p>
        </article>
      </div>

      <div className="flex flex-wrap gap-3">
        <Link href={`/clients/${clientId}/workforce`} className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800">
          Abrir Workforce
        </Link>
        <Link href={`/clients/${clientId}/payroll`} className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800">
          Abrir Payroll
        </Link>
        <Link href={`/clients/${clientId}/academy`} className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800">
          Abrir Academy
        </Link>
        {context.permissions.has('ai.use') && (
          <Link href={`/clients/${clientId}/assistant`} className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800">
            Assistente interno
          </Link>
        )}
      </div>

      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-950">Contratos e serviços</h2>
          <p className="mt-1 text-sm text-slate-600">A activação do contrato exige evidência de assinatura verificada.</p>
        </div>
        {(contracts ?? []).length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Ainda não existem contratos para esta organização.</p>
        ) : (
          <div className="space-y-4">
            {(contracts ?? []).map((contract: any) => (
              <article key={contract.id} className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-slate-950">{contract.contract_number}</h3>
                    <p className="mt-1 text-xs text-slate-500">
                      {contract.starts_at ?? 'Sem início definido'} — {contract.ends_at ?? 'Sem fim definido'}
                    </p>
                  </div>
                  <span className="rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700">{contract.status}</span>
                </div>
                <ul className="mt-4 flex flex-wrap gap-2">
                  {(servicesByContract.get(contract.id) ?? []).map((item: any) => {
                    const service = serviceByKey.get(item.service_key)
                    return (
                      <li key={item.id} className="rounded-md bg-slate-100 px-3 py-1.5 text-xs text-slate-700">
                        {service?.display_name ?? item.service_key} · {item.status}
                      </li>
                    )
                  })}
                </ul>
                {canManage && contract.status === 'pending_signature' && (
                  <ContractActivationForm contractId={contract.id} />
                )}
                {contract.signature_reference && (
                  <p className="mt-3 text-xs text-slate-500">Evidência de assinatura registada.</p>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </section>
  )
}
