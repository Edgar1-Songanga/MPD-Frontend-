import { redirect } from 'next/navigation'
import { getPlatformAdminContext } from '@/lib/platform/auth'
import { createServiceClient } from '@/lib/supabase/service'
import { AutomationApprovalControl } from '@/components/automation/automation-approval-control'

export const dynamic = 'force-dynamic'

const executionStatuses = ['queued','running','waiting_approval','retry_scheduled','succeeded','failed','cancelled'] as const
const outboxStatuses = ['pending','processing','retry','processed','dead_letter'] as const

function countValue(value: number | null | undefined) {
  return new Intl.NumberFormat('pt-AO').format(value ?? 0)
}

export default async function PlatformAutomationPage() {
  const context = await getPlatformAdminContext()
  if (!context) redirect('/login')
  if (!context.permissions.has('automation.read')) redirect('/unauthorized')

  const service = createServiceClient() as any
  const canSeeAllClients = context.permissions.has('clients.manage')
  let scopedClientIds: string[] | null = null
  const approvalLevels = new Map<string, string>()

  if (!canSeeAllClients) {
    const { data: assignments, error: assignmentError } = await service
      .from('client_operator_assignments')
      .select('client_id, access_level')
      .eq('operator_user_id', context.user.id)
      .eq('status', 'active')
    if (assignmentError) {
      return <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">Não foi possível carregar as atribuições operacionais.</p>
    }
    const assignmentRows = (assignments ?? []) as Array<{
      client_id: string
      access_level: string
    }>
    scopedClientIds = Array.from(new Set<string>(assignmentRows.map((item) => item.client_id)))
    for (const assignment of assignmentRows) {
      approvalLevels.set(assignment.client_id, assignment.access_level)
    }
    if (scopedClientIds?.length === 0) {
      return (
        <section className="mx-auto max-w-6xl space-y-4">
          <h1 className="text-3xl font-semibold tracking-tight text-slate-950">Automação</h1>
          <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">Não existem workspaces atribuídos à tua conta.</p>
        </section>
      )
    }
  }

  const [
    { data: control },
    ...executionCounts
  ] = await Promise.all([
    service.from('platform_operation_controls')
      .select('operational_state, implementation_state, maintenance_message')
      .eq('operation_key','automation_engine')
      .maybeSingle(),
    ...executionStatuses.map((status) => {
      let query = service.from('automation_executions').select('id',{count:'exact',head:true}).eq('status',status)
      if (scopedClientIds) query = query.in('client_id', scopedClientIds)
      return query
    }),
  ])

  const executionReady = executionCounts.every((result: any) => !result.error)
  if (!control || !executionReady) {
    return (
      <section className="mx-auto max-w-6xl space-y-4">
        <div>
          <p className="text-sm font-medium text-slate-500">Operações</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Automação</h1>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <p className="font-medium text-slate-900">A estrutura de automação ainda não está disponível nesta base de dados.</p>
          <p className="mt-2 text-sm text-slate-600">As migrações de automação estão preparadas no ramo de desenvolvimento, mas ainda não foram aplicadas à base de dados activa. Esta página não activa nem executa tarefas.</p>
        </div>
      </section>
    )
  }

  const [
    ...outboxCounts
  ] = await Promise.all(outboxStatuses.map((status) => {
    let query = service.from('automation_outbox').select('id',{count:'exact',head:true}).eq('status',status)
    if (scopedClientIds) query = query.in('client_id', scopedClientIds)
    return query
  }))

  let recentQuery = service.from('automation_executions')
    .select('id, automation_id, automation_version, client_id, status, attempt, max_attempts, failure_code, next_attempt_at, created_at, updated_at, requested_by')
    .order('created_at',{ascending:false}).limit(25)
  let deadQuery = service.from('automation_outbox')
    .select('id, client_id, event_type, aggregate_type, aggregate_id, attempts, last_error_code, created_at')
    .eq('status','dead_letter').order('created_at',{ascending:false}).limit(20)
  let approvalCountQuery = service.from('automation_approvals')
    .select('id',{count:'exact',head:true}).eq('decision','pending')
  let approvalRowsQuery = service.from('automation_approvals')
    .select('id, execution_id, client_id, requested_approver, reason, created_at')
    .eq('decision','pending').order('created_at',{ascending:true}).limit(50)
  if (scopedClientIds) {
    recentQuery = recentQuery.in('client_id', scopedClientIds)
    deadQuery = deadQuery.in('client_id', scopedClientIds)
    approvalCountQuery = approvalCountQuery.in('client_id', scopedClientIds)
    approvalRowsQuery = approvalRowsQuery.in('client_id', scopedClientIds)
  }

  const [{ data: recentExecutions, error: recentError }, { data: deadLetters, error: deadError }, { count: pendingApprovals, error: approvalError }, { data: approvalRows, error: approvalRowsError }, { count: enabledDefinitions, error: definitionError }] = await Promise.all([
    recentQuery,
    deadQuery,
    approvalCountQuery,
    approvalRowsQuery,
    service.from('automation_definitions').select('automation_id',{count:'exact',head:true}).eq('is_enabled',true),
  ])

  const approvalExecutionIds = (approvalRows ?? []).map((item: any) => item.execution_id)
  const { data: approvalExecutions, error: approvalExecutionError } = approvalExecutionIds.length
    ? await service.from('automation_executions').select('id, automation_id, requested_by, status').in('id', approvalExecutionIds)
    : { data: [], error: null }
  const approvalExecutionById = new Map((approvalExecutions ?? []).map((item: any) => [item.id, item]))

  const dataUnavailable = recentError || deadError || approvalError || approvalRowsError || approvalExecutionError || definitionError || outboxCounts.some((item: any) => item.error)
  if (dataUnavailable) {
    return (
      <section className="mx-auto max-w-6xl space-y-4">
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950">Automação</h1>
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Não foi possível carregar todos os indicadores. Nenhuma acção operacional foi executada.</p>
      </section>
    )
  }

  const executionTotal = executionCounts.reduce((sum: number, result: any) => sum + (result.count ?? 0), 0)
  const outboxTotal = outboxCounts.reduce((sum: number, result: any) => sum + (result.count ?? 0), 0)
  const metricCards = [
    { label: 'Execuções registadas', value: executionTotal },
    { label: 'Eventos na outbox', value: outboxTotal },
    { label: 'Aprovações pendentes', value: pendingApprovals ?? 0 },
    { label: 'Definições activas', value: enabledDefinitions ?? 0 },
  ]

  return (
    <section className="mx-auto max-w-6xl space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-slate-500">Operações</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Automação</h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-600">Monitorização de eventos, execuções, aprovações e falhas. As aprovações atribuídas podem ser decididas; a activação de fluxos e o reprocessamento continuam reservados.</p>
        </div>
        <span className="rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700">
          {control.operational_state === 'enabled' && control.implementation_state === 'available' ? 'Execução autorizada' : 'Execução bloqueada'}
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metricCards.map((metric) => (
          <article key={metric.label} className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs text-slate-500">{metric.label}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-950">{countValue(metric.value)}</p>
          </article>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-950">Estado das execuções</h2>
          <dl className="mt-4 space-y-3">
            {executionStatuses.map((status,index) => (
              <div key={status} className="flex items-center justify-between gap-3 text-sm">
                <dt className="text-slate-600">{status}</dt>
                <dd className="font-semibold tabular-nums text-slate-950">{countValue(executionCounts[index]?.count)}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-950">Estado da outbox</h2>
          <dl className="mt-4 space-y-3">
            {outboxStatuses.map((status,index) => (
              <div key={status} className="flex items-center justify-between gap-3 text-sm">
                <dt className="text-slate-600">{status}</dt>
                <dd className="font-semibold tabular-nums text-slate-950">{countValue(outboxCounts[index]?.count)}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-slate-950">Aprovações pendentes</h2>
          <p className="mt-1 text-xs text-slate-500">A decisão fica auditada e só é permitida a um aprovador atribuído ou gestor autorizado. O próprio solicitante não pode aprovar.</p>
        </div>
        {(approvalRows ?? []).length === 0 ? (
          <p className="p-5 text-sm text-slate-500">Não existem aprovações pendentes nos workspaces visíveis.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {(approvalRows ?? []).map((item: any) => {
              const execution: any = approvalExecutionById.get(item.execution_id)
              const isAssignedApprover = item.requested_approver === null || item.requested_approver === context.user.id
              const canApprove = context.permissions.has('automation.approve') &&
                (canSeeAllClients || approvalLevels.get(item.client_id) === 'approve') &&
                (canSeeAllClients || isAssignedApprover) &&
                execution?.requested_by !== context.user.id
              return (
                <li key={item.id} className="flex flex-wrap items-start justify-between gap-4 p-5">
                  <div className="min-w-0 space-y-1">
                    <p className="font-semibold text-slate-900">{execution?.automation_id ?? 'Automação'}</p>
                    <p className="text-xs text-slate-500">Cliente {item.client_id.slice(0,8)}… · {new Date(item.created_at).toLocaleString('pt-AO',{timeZone:'Africa/Luanda'})}</p>
                    <p className="text-sm text-slate-700">{item.reason}</p>
                    {execution?.requested_by === context.user.id && <p className="text-xs text-amber-700">Não podes aprovar uma execução solicitada pela tua própria conta.</p>}
                    {!canApprove && execution?.requested_by !== context.user.id && <p className="text-xs text-slate-500">A decisão exige o aprovador atribuído a este cliente.</p>}
                  </div>
                  {canApprove && <AutomationApprovalControl approvalId={item.id} />}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-slate-950">Execuções recentes</h2>
          <p className="mt-1 text-xs text-slate-500">Não são apresentados payloads nem dados pessoais dos clientes.</p>
        </div>
        {(recentExecutions ?? []).length === 0 ? (
          <p className="p-5 text-sm text-slate-500">Ainda não existem execuções.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Automação</th>
                  <th className="px-4 py-3 font-medium">Cliente</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3 font-medium">Tentativas</th>
                  <th className="px-4 py-3 font-medium">Falha</th>
                  <th className="px-4 py-3 font-medium">Criada</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(recentExecutions ?? []).map((item: any) => (
                  <tr key={item.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">{item.automation_id} <span className="text-xs text-slate-400">v{item.automation_version}</span></td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{item.client_id.slice(0,8)}…</td>
                    <td className="px-4 py-3 text-slate-700">{item.status}</td>
                    <td className="px-4 py-3 tabular-nums text-slate-700">{item.attempt}/{item.max_attempts}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{item.failure_code ?? '—'}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{new Date(item.created_at).toLocaleString('pt-AO',{timeZone:'Africa/Luanda'})}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-slate-950">Eventos em dead-letter</h2>
        </div>
        {(deadLetters ?? []).length === 0 ? (
          <p className="p-5 text-sm text-slate-500">Não existem eventos em dead-letter.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Evento</th>
                  <th className="px-4 py-3 font-medium">Agregado</th>
                  <th className="px-4 py-3 font-medium">Tentativas</th>
                  <th className="px-4 py-3 font-medium">Último erro</th>
                  <th className="px-4 py-3 font-medium">Data</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(deadLetters ?? []).map((item: any) => (
                  <tr key={item.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">{item.event_type}</td>
                    <td className="px-4 py-3 text-slate-700">{item.aggregate_type} · {item.aggregate_id.slice(0,8)}…</td>
                    <td className="px-4 py-3 tabular-nums text-slate-700">{item.attempts}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{item.last_error_code ?? '—'}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{new Date(item.created_at).toLocaleString('pt-AO',{timeZone:'Africa/Luanda'})}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  )
}
