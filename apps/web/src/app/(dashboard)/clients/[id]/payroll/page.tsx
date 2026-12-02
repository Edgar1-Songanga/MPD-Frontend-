import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { requireClientOperatorAccess, assertClientOperationEnabled, ClientOperationUnavailableError } from '@/lib/client/operators'
import { PayrollPeriodForm, PayrollItemForm, PayrollPeriodStatusControl } from '@/components/payroll/payroll-forms'

type Props = { params: Promise<{ id: string }> }

export const dynamic = 'force-dynamic'

export default async function ClientPayrollPage({ params }: Props) {
  const { id: clientId } = await params
  let operator
  try {
    operator = await requireClientOperatorAccess(clientId, 'read')
  } catch {
    redirect('/unauthorized')
  }

  let operation
  try {
    operation = await assertClientOperationEnabled('payroll', 'read')
  } catch (error) {
    if (error instanceof ClientOperationUnavailableError) {
      return (
        <section className="mx-auto max-w-6xl space-y-4">
          <div>
            <p className="text-sm font-medium text-slate-500">Operação do cliente</p>
            <h1 className="mt-2 text-2xl font-semibold text-slate-950">Payroll</h1>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <p className="font-medium text-slate-900">O módulo ainda não está operacional</p>
            <p className="mt-2 text-sm text-slate-600">A preparação de períodos e rubricas está implementada no código, mas a operação permanece desactivada até à aplicação das migrações, validação jurídica e aprovação do controlo operacional.</p>
          </div>
        </section>
      )
    }
    throw error
  }

  const supabase = await createClient() as any
  const [{ data: organization }, { data: periods, error: periodError }, { data: employees, error: employeeError }, { data: items, error: itemError }] =
    await Promise.all([
      supabase.from('client_organizations').select('display_name, timezone').eq('id', clientId).maybeSingle(),
      supabase.from('client_payroll_periods')
        .select('id, period_code, starts_on, ends_on, currency_code, status, created_by, approved_by, approved_at, created_at')
        .eq('client_id', clientId)
        .order('starts_on', { ascending: false })
        .limit(100),
      supabase.from('client_employees')
        .select('id, employee_number, first_name, last_name, employment_status')
        .eq('client_id', clientId)
        .eq('employment_status', 'active')
        .order('last_name')
        .limit(500),
      supabase.from('client_payroll_items')
        .select('id, payroll_period_id, employee_id, item_code, item_type, amount_minor, currency_code, description, status')
        .eq('client_id', clientId)
        .order('item_code')
        .limit(2000),
    ])

  if (!organization || periodError || employeeError || itemError) {
    return <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">Não foi possível carregar os registos de Payroll.</p>
  }

  const clientTimeZone = (() => {
    const candidate = organization.timezone || 'UTC'
    try {
      new Intl.DateTimeFormat('en', { timeZone: candidate }).format()
      return candidate
    } catch {
      return 'UTC'
    }
  })()

  const periodRows = (periods ?? []) as Array<{
    id: string
    period_code: string
    starts_on: string
    ends_on: string
    currency_code: string
    status: string
    created_by: string | null
    approved_by: string | null
    approved_at: string | null
  }>
  const employeeOptions = (employees ?? []).map((employee: any) => ({
    id: employee.id,
    employeeNumber: employee.employee_number,
    name: `${employee.first_name} ${employee.last_name}`,
  }))
  const itemsByPeriod = new Map<string, any[]>()
  for (const item of items ?? []) {
    const current = itemsByPeriod.get(item.payroll_period_id) ?? []
    current.push(item)
    itemsByPeriod.set(item.payroll_period_id, current)
  }

  const canWrite = operation.operational_state === 'enabled' &&
    (operator.accessLevel === 'global' || operator.accessLevel === 'operate' || operator.accessLevel === 'approve')
  const canApprove = operator.accessLevel === 'global' || operator.accessLevel === 'approve'

  return (
    <section className="mx-auto max-w-6xl space-y-8">
      <div>
        <p className="text-sm font-medium text-slate-500">{organization.display_name}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Payroll</h1>
        <p className="mt-2 max-w-3xl text-sm text-slate-600">Preparação de períodos, rubricas e revisão com separação entre quem prepara e quem aprova. Esta versão não calcula impostos, não determina salários líquidos e não executa pagamentos.</p>
      </div>

      {canWrite && <PayrollPeriodForm clientId={clientId} />}

      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-950">Períodos de processamento</h2>
          <p className="mt-1 text-sm text-slate-600">{periodRows.length} períodos registados.</p>
        </div>

        {periodRows.length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Ainda não existem períodos de Payroll.</p>
        ) : (
          <div className="space-y-4">
            {periodRows.map((period) => {
              const periodItems = itemsByPeriod.get(period.id) ?? []
              return (
                <article key={period.id} className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold text-slate-950">{period.period_code}</h3>
                      <p className="mt-1 text-xs text-slate-500">{period.starts_on} — {period.ends_on} · {period.currency_code}</p>
                    </div>
                    <span className="rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700">{period.status}</span>
                  </div>

                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[650px] text-left text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-500">
                        <tr>
                          <th className="px-3 py-2 font-medium">Colaborador</th>
                          <th className="px-3 py-2 font-medium">Rubrica</th>
                          <th className="px-3 py-2 font-medium">Tipo</th>
                          <th className="px-3 py-2 font-medium">Montante (unidade mínima)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {periodItems.map((item: any) => {
                          const employee = employees?.find((candidate: any) => candidate.id === item.employee_id)
                          return (
                            <tr key={item.id}>
                              <td className="px-3 py-2 text-slate-700">{employee ? `${employee.employee_number} — ${employee.first_name} ${employee.last_name}` : item.employee_id}</td>
                              <td className="px-3 py-2 font-medium text-slate-900">{item.item_code}</td>
                              <td className="px-3 py-2 text-slate-700">{item.item_type}</td>
                              <td className="px-3 py-2 font-mono text-slate-700">{String(item.amount_minor)}</td>
                            </tr>
                          )
                        })}
                        {periodItems.length === 0 && (
                          <tr><td colSpan={4} className="px-3 py-4 text-sm text-slate-500">Ainda não existem rubricas neste período.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {canWrite && period.status === 'draft' && (
                    <PayrollItemForm clientId={clientId} periodId={period.id} employees={employeeOptions} />
                  )}
                  <PayrollPeriodStatusControl
                    periodId={period.id}
                    status={period.status}
                    createdBy={period.created_by}
                    actorId={operator.user.id}
                    canOperate={canWrite}
                    canApprove={canApprove}
                  />
                  {period.approved_at && (
                    <p className="mt-3 text-xs text-slate-500">Aprovado em {new Date(period.approved_at).toLocaleString('pt-AO', { dateStyle: 'medium', timeStyle: 'short', timeZone: clientTimeZone })}</p>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </section>
    </section>
  )
}
