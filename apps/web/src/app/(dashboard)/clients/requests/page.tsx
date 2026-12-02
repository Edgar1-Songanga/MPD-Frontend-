import { redirect } from 'next/navigation'
import { getPlatformAdminContext } from '@/lib/platform/auth'
import { createServiceClient } from '@/lib/supabase/service'
import { RequestStatusControl } from '@/components/client/request-status-control'

export const dynamic = 'force-dynamic'

const statusLabels: Record<string, string> = {
  submitted: 'Submetido',
  triaged: 'Em triagem',
  in_progress: 'Em execução',
  waiting_client: 'A aguardar o cliente',
  awaiting_approval: 'A aguardar aprovação',
  completed: 'Concluído',
  rejected: 'Recusado',
  cancelled: 'Cancelado',
}

export default async function ClientServiceRequestsPage() {
  const context = await getPlatformAdminContext()
  if (!context) redirect('/unauthorized')

  const service = createServiceClient() as any
  let clientIds: string[] | null = null
  let assignmentByClient = new Map<string, string>()
  const canManageAll = context.permissions.has('clients.manage')

  if (!canManageAll) {
    const { data: assignments, error: assignmentError } = await service
      .from('client_operator_assignments')
      .select('client_id, access_level')
      .eq('operator_user_id', context.user.id)
      .eq('status', 'active')

    if (assignmentError) {
      return <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">Não foi possível verificar as atribuições operacionais.</p>
    }

    clientIds = (assignments ?? []).map((item: { client_id: string }) => item.client_id)
    assignmentByClient = new Map((assignments ?? []).map((item: { client_id: string; access_level: string }) => [item.client_id, item.access_level]))
    if (clientIds && clientIds.length === 0) {
      return (
        <section className="space-y-3">
          <h1 className="text-2xl font-semibold text-slate-950">Pedidos de serviço</h1>
          <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">Não tens clientes atribuídos para acompanhamento.</p>
        </section>
      )
    }
  }

  let requestQuery = service
    .from('client_service_requests')
    .select('id, client_id, request_type, title, status, created_at, updated_at')
    .order('created_at', { ascending: false })
    .limit(200)

  if (clientIds) requestQuery = requestQuery.in('client_id', clientIds)

  const { data: requests, error } = await requestQuery
  if (error) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h1 className="text-xl font-semibold text-slate-950">Pedidos de serviço</h1>
        <p className="mt-2 text-sm text-slate-600">A fila ficará disponível quando a estrutura de clientes estiver aplicada e validada.</p>
      </section>
    )
  }

  const visibleClientIds = [...new Set((requests ?? []).map((item: any) => item.client_id))]
  const { data: organizations } = visibleClientIds.length
    ? await service.from('client_organizations').select('id, display_name').in('id', visibleClientIds)
    : { data: [] }
  const organizationNames = new Map((organizations ?? []).map((item: any) => [item.id, item.display_name]))

  return (
    <section className="mx-auto max-w-6xl space-y-6">
      <div>
        <p className="text-sm font-medium text-slate-500">Operação de serviços</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Pedidos de serviço</h1>
        <p className="mt-2 text-sm text-slate-600">Fila de pedidos limitada aos clientes que podes acompanhar.</p>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {(requests ?? []).length === 0 ? (
          <p className="p-6 text-sm text-slate-500">Ainda não existem pedidos de serviço para os teus clientes atribuídos.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {(requests ?? []).map((item: any) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-950">{item.title}</p>
                  <p className="mt-1 text-xs text-slate-500">{organizationNames.get(item.client_id) ?? 'Cliente'} · {item.request_type}</p>
                  <p className="mt-1 text-xs text-slate-500">Recebido: {new Date(item.created_at).toLocaleString('pt-AO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Luanda' })}</p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <span className="rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700">
                    {statusLabels[item.status] ?? item.status}
                  </span>
                  <RequestStatusControl
                    requestId={item.id}
                    status={item.status}
                    canOperate={canManageAll || ['operate', 'approve'].includes(assignmentByClient.get(item.client_id) ?? '')}
                    canApprove={canManageAll || assignmentByClient.get(item.client_id) === 'approve'}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
