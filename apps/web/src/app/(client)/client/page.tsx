import { redirect } from 'next/navigation'
import { ClientServiceRequestForm } from '@/components/client/client-service-request-form'
import { NotificationFeed } from '@/components/client/notification-feed'
import { createClient } from '@/lib/supabase/server'
import {
  assertClientPortalEnabled,
  getClientMembershipContext,
} from '@/lib/client/auth'

export default async function ClientHomePage() {
  let context
  try {
    context = await getClientMembershipContext()
  } catch {
    redirect('/client-unavailable')
  }

  if (!context) redirect('/login')
  if (context.workspaces.length === 0) redirect('/unauthorized')

  try {
    await assertClientPortalEnabled('read')
  } catch {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Portal do cliente</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">A área de serviços está a ser preparada</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">
          A tua associação à organização foi reconhecida. A consulta de contratos,
          pedidos e entregáveis será disponibilizada quando os controlos operacionais
          e os serviços contratados estiverem activos.
        </p>
      </section>
    )
  }

  const client = await createClient() as any
  const clientIds = context.workspaces.map((workspace) => workspace.id)
  const [{ data: contracts, error: contractsError }, { data: requests, error: requestsError }, { data: contractServices, error: contractServicesError }, { data: catalogue, error: catalogueError }] =
    await Promise.all([
      client
        .from('service_contracts')
        .select('id, client_id, contract_number, status, starts_at, ends_at')
        .in('client_id', clientIds)
        .order('created_at', { ascending: false }),
      client
        .from('client_service_requests')
        .select('id, client_id, title, status, created_at')
        .in('client_id', clientIds)
        .order('created_at', { ascending: false })
        .limit(20),
      client
        .from('contract_services')
        .select('id, contract_id, service_key, status')
        .eq('status', 'active'),
      client
        .from('service_catalog')
        .select('service_key, display_name, availability')
        .eq('availability', 'available'),
    ])

  if (contractsError || requestsError || contractServicesError || catalogueError) {
    return (
      <section className="rounded-xl border border-amber-200 bg-white p-6">
        <h1 className="text-lg font-semibold text-slate-950">Não foi possível carregar os serviços</h1>
        <p className="mt-2 text-sm text-slate-600">Tenta novamente mais tarde ou contacta o responsável pelo serviço.</p>
      </section>
    )
  }

  const workspaceName = new Map(context.workspaces.map((workspace) => [workspace.id, workspace.displayName]))
  const today = new Date().toISOString().slice(0, 10)
  const activeContracts = (contracts ?? []).filter((contract: any) =>
    contract.status === 'active' &&
    (!contract.starts_at || contract.starts_at <= today) &&
    (!contract.ends_at || contract.ends_at >= today)
  )
  const activeContractIds = new Set(activeContracts.map((contract: any) => contract.id))
  const requestAllowedClientIds = new Set(context.workspaces
    .filter((workspace) => ['owner', 'admin', 'approver'].includes(workspace.role))
    .map((workspace) => workspace.id))
  const availableServiceKeys = new Set((catalogue ?? []).map((service: any) => service.service_key))
  const requestableServices = (contractServices ?? [])
    .filter((item: any) => item.status === 'active' && activeContractIds.has(item.contract_id) && availableServiceKeys.has(item.service_key))
    .map((item: any) => {
      const contract = activeContracts.find((candidate: any) => candidate.id === item.contract_id)
      const service = (catalogue ?? []).find((candidate: any) => candidate.service_key === item.service_key)
      if (!requestAllowedClientIds.has(contract.client_id)) return null
      return {
        id: item.id,
        clientId: contract.client_id,
        clientName: workspaceName.get(contract.client_id) ?? 'Organização',
        contractNumber: contract.contract_number,
        serviceKey: item.service_key,
        serviceName: service.display_name,
      }
    })
    .filter(Boolean)
  const { data: notifications } = await client
    .from('client_notifications')
    .select('id, title, body, notification_type, resource_type, resource_id, read_at, created_at')
    .eq('recipient_user_id', context.user.id)
    .order('created_at', { ascending: false })
    .limit(20)

  return (
    <section className="space-y-8">
      <div>
        <p className="text-sm font-medium text-slate-500">Área reservada do cliente</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Os teus serviços</h1>
        <p className="mt-3 text-sm text-slate-600">Consulta os contratos e acompanha os pedidos submetidos à Magestade.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {context.workspaces.map((workspace) => (
          <article key={workspace.id} className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold text-slate-950">{workspace.displayName}</h2>
            <p className="mt-1 text-xs text-slate-500">Estado da organização: {workspace.status}</p>
            <p className="mt-3 text-xs text-slate-500">Acesso: {workspace.role}</p>
          </article>
        ))}
      </div>

      <NotificationFeed notifications={notifications ?? []} />

      <div>
        <h2 className="text-lg font-semibold text-slate-950">Solicitar um serviço</h2>
        <p className="mt-1 text-sm text-slate-600">Submete pedidos associados aos serviços activos no teu contrato.</p>
        <div className="mt-3">
          <ClientServiceRequestForm services={requestableServices} />
        </div>
      </div>

      <div>
        <h2 className="text-lg font-semibold text-slate-950">Contratos</h2>
        <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {(contracts ?? []).length === 0 ? (
            <p className="p-5 text-sm text-slate-500">Ainda não existem contratos disponíveis nesta área.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {(contracts ?? []).map((contract: any) => (
                <li key={contract.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{contract.contract_number}</p>
                    <p className="mt-1 text-xs text-slate-500">{workspaceName.get(contract.client_id)}</p>
                  </div>
                  <span className="text-xs font-medium text-slate-600">{contract.status}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div>
        <h2 className="text-lg font-semibold text-slate-950">Pedidos de serviço recentes</h2>
        <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {(requests ?? []).length === 0 ? (
            <p className="p-5 text-sm text-slate-500">Ainda não submeteste pedidos de serviço.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {(requests ?? []).map((item: any) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{item.title}</p>
                    <p className="mt-1 text-xs text-slate-500">{workspaceName.get(item.client_id)}</p>
                  </div>
                  <span className="text-xs font-medium text-slate-600">{item.status}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}
