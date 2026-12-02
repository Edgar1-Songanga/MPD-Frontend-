import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { requireClientOperatorAccess, assertClientOperationEnabled, ClientOperationUnavailableError } from '@/lib/client/operators'
import { EmployeeCreateForm } from '@/components/workforce/employee-create-form'
import { AttendanceCreateForm } from '@/components/workforce/attendance-create-form'
import { EmployeeStatusControl } from '@/components/workforce/employee-status-control'

type Props = { params: Promise<{ id: string }> }

export default async function ClientWorkforcePage({ params }: Props) {
  const { id: clientId } = await params
  let operator
  try {
    operator = await requireClientOperatorAccess(clientId, 'read')
  } catch {
    redirect('/unauthorized')
  }

  let operation
  try {
    operation = await assertClientOperationEnabled('workforce', 'read')
  } catch (error) {
    if (error instanceof ClientOperationUnavailableError) {
      return (
        <section className="mx-auto max-w-5xl space-y-4">
          <div>
            <p className="text-sm font-medium text-slate-500">Operação do cliente</p>
            <h1 className="mt-2 text-2xl font-semibold text-slate-950">Workforce</h1>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <p className="font-medium text-slate-900">O módulo ainda não está operacional</p>
            <p className="mt-2 text-sm text-slate-600">
              A persistência, as permissões e os fluxos estão preparados para validação.
              A operação permanece desactivada até à conclusão dos testes e aprovação do controlo operacional.
            </p>
          </div>
        </section>
      )
    }
    throw error
  }

  const supabase = await createClient() as any
  const [{ data: organization }, { data: employees, error: employeeError }, { data: attendance, error: attendanceError }] =
    await Promise.all([
      supabase
        .from('client_organizations')
        .select('display_name')
        .eq('id', clientId)
        .maybeSingle(),
      supabase
        .from('client_employees')
        .select('id, employee_number, first_name, last_name, department, job_title, start_date, end_date, employment_status')
        .eq('client_id', clientId)
        .order('last_name', { ascending: true })
        .limit(500),
      supabase
        .from('client_attendance_entries')
        .select('id, employee_id, work_date, clock_in, clock_out, break_minutes, attendance_status')
        .eq('client_id', clientId)
        .order('work_date', { ascending: false })
        .limit(30),
    ])

  if (!organization || employeeError || attendanceError) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h1 className="text-lg font-semibold text-slate-950">Não foi possível carregar os dados de Workforce</h1>
        <p className="mt-2 text-sm text-slate-600">Confirma o acesso ao cliente e tenta novamente.</p>
      </section>
    )
  }

  const employeeRows = (employees ?? []) as Array<{
    id: string
    employee_number: string
    first_name: string
    last_name: string
    department: string
    job_title: string
    start_date: string
    end_date: string | null
    employment_status: string
  }>
  const employeeNames = new Map(employeeRows.map((employee) => [
    employee.id,
    `${employee.employee_number} — ${employee.first_name} ${employee.last_name}`,
  ]))
  const canWrite = operation.operational_state === 'enabled' &&
    (operator.accessLevel === 'global' || operator.accessLevel === 'operate' || operator.accessLevel === 'approve')
  const employeeOptions = employeeRows
    .filter((employee) => employee.employment_status === 'active')
    .map((employee) => ({
      id: employee.id,
      employeeNumber: employee.employee_number,
      name: `${employee.first_name} ${employee.last_name}`,
    }))

  return (
    <section className="mx-auto max-w-6xl space-y-8">
      <div>
        <p className="text-sm font-medium text-slate-500">{organization.display_name}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Workforce</h1>
        <p className="mt-2 text-sm text-slate-600">Registos de colaboradores e assiduidade desta organização cliente.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <article className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs text-slate-500">Registos de colaboradores</p>
          <p className="mt-2 text-2xl font-semibold text-slate-950">{employeeRows.length}</p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs text-slate-500">Colaboradores activos</p>
          <p className="mt-2 text-2xl font-semibold text-slate-950">{employeeRows.filter((employee) => employee.employment_status === 'active').length}</p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs text-slate-500">Registos recentes de assiduidade</p>
          <p className="mt-2 text-2xl font-semibold text-slate-950">{(attendance ?? []).length}</p>
        </article>
      </div>

      {canWrite ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <EmployeeCreateForm clientId={clientId} />
          <AttendanceCreateForm clientId={clientId} employees={employeeOptions} />
        </div>
      ) : (
        <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600">
          A tua atribuição permite consulta, mas não alterações neste módulo.
        </p>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-slate-950">Colaboradores</h2>
        </div>
        {employeeRows.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">Ainda não existem registos de colaboradores para esta organização.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Número</th>
                  <th className="px-5 py-3 font-medium">Nome</th>
                  <th className="px-5 py-3 font-medium">Departamento</th>
                  <th className="px-5 py-3 font-medium">Função</th>
                  <th className="px-5 py-3 font-medium">Estado</th>
                  <th className="px-5 py-3 font-medium">Início</th>
                  {canWrite && <th className="px-5 py-3 font-medium">Gestão de estado</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employeeRows.map((employee) => (
                  <tr key={employee.id}>
                    <td className="px-5 py-3 font-medium text-slate-900">{employee.employee_number}</td>
                    <td className="px-5 py-3 text-slate-700">{employee.first_name} {employee.last_name}</td>
                    <td className="px-5 py-3 text-slate-700">{employee.department}</td>
                    <td className="px-5 py-3 text-slate-700">{employee.job_title}</td>
                    <td className="px-5 py-3 text-slate-700">{employee.employment_status}</td>
                    <td className="px-5 py-3 text-slate-700">{employee.start_date}</td>
                    {canWrite && (
                      <td className="px-5 py-3">
                        <EmployeeStatusControl
                          clientId={clientId}
                          employeeId={employee.id}
                          status={employee.employment_status}
                        />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-slate-950">Assiduidade recente</h2>
        </div>
        {(attendance ?? []).length === 0 ? (
          <p className="p-5 text-sm text-slate-500">Ainda não existem registos de assiduidade.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {(attendance ?? []).map((item: any) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <div>
                  <p className="font-medium text-slate-900">{employeeNames.get(item.employee_id) ?? item.employee_id}</p>
                  <p className="mt-1 text-xs text-slate-500">{item.work_date}</p>
                </div>
                <span className="text-xs text-slate-600">{item.attendance_status}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
