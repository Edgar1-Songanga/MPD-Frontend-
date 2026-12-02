import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { requireClientOperatorAccess, assertClientOperationEnabled, ClientOperationUnavailableError } from '@/lib/client/operators'
import {
  AcademyProgramForm,
  AcademyEnrolmentForm,
  AcademyProgramStatusControl,
  AcademyEnrolmentStatusControl,
} from '@/components/academy/academy-forms'

type Props = { params: Promise<{ id: string }> }

export const dynamic = 'force-dynamic'

export default async function ClientAcademyPage({ params }: Props) {
  const { id: clientId } = await params
  let operator
  try {
    operator = await requireClientOperatorAccess(clientId, 'read')
  } catch {
    redirect('/unauthorized')
  }

  let operation
  try {
    operation = await assertClientOperationEnabled('academy', 'read')
  } catch (error) {
    if (error instanceof ClientOperationUnavailableError) {
      return (
        <section className="mx-auto max-w-6xl space-y-4">
          <div>
            <p className="text-sm font-medium text-slate-500">Operação do cliente</p>
            <h1 className="mt-2 text-2xl font-semibold text-slate-950">Academy</h1>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <p className="font-medium text-slate-900">O módulo ainda não está operacional</p>
            <p className="mt-2 text-sm text-slate-600">A gestão de programas e inscrições está preparada, mas a operação permanece desactivada até à aplicação das migrações e validação de conteúdos, instrutores e critérios de certificação.</p>
          </div>
        </section>
      )
    }
    throw error
  }

  const supabase = await createClient() as any
  const [{ data: organization }, { data: programs, error: programError }, { data: enrollments, error: enrollmentError }, { data: employees, error: employeeError }] =
    await Promise.all([
      supabase.from('client_organizations').select('display_name, timezone').eq('id', clientId).maybeSingle(),
      supabase.from('client_training_programs')
        .select('id, program_code, title, description, delivery_mode, status, starts_at, ends_at, capacity, published_by, published_at, created_by')
        .eq('client_id', clientId)
        .order('created_at', { ascending: false })
        .limit(200),
      supabase.from('client_training_enrollments')
        .select('id, program_id, employee_id, status, progress_percent, invited_at, started_at, completed_at, completed_by')
        .eq('client_id', clientId)
        .order('created_at', { ascending: false })
        .limit(1000),
      supabase.from('client_employees')
        .select('id, employee_number, first_name, last_name, employment_status')
        .eq('client_id', clientId)
        .eq('employment_status', 'active')
        .order('last_name')
        .limit(500),
    ])

  if (!organization || programError || enrollmentError || employeeError) {
    return <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">Não foi possível carregar os registos de Academy.</p>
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

  const employeeOptions = (employees ?? []).map((employee: any) => ({
    id: employee.id,
    employeeNumber: employee.employee_number,
    name: `${employee.first_name} ${employee.last_name}`,
  }))
  const enrollmentsByProgram = new Map<string, any[]>()
  for (const enrollment of enrollments ?? []) {
    const rows = enrollmentsByProgram.get(enrollment.program_id) ?? []
    rows.push(enrollment)
    enrollmentsByProgram.set(enrollment.program_id, rows)
  }

  const canWrite = operation.operational_state === 'enabled' &&
    ['global','operate','approve'].includes(operator.accessLevel)
  const canApprove = operator.accessLevel === 'global' || operator.accessLevel === 'approve'

  return (
    <section className="mx-auto max-w-6xl space-y-8">
      <div>
        <p className="text-sm font-medium text-slate-500">{organization.display_name}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Academy</h1>
        <p className="mt-2 max-w-3xl text-sm text-slate-600">Programas de formação, inscrições, acompanhamento de progresso e conclusão. A emissão de certificados e acreditações não está activada nesta fase.</p>
      </div>

      {canWrite && <AcademyProgramForm clientId={clientId} timeZone={clientTimeZone} />}

      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-950">Programas de formação</h2>
          <p className="mt-1 text-sm text-slate-600">{(programs ?? []).length} programas registados.</p>
        </div>
        {(programs ?? []).length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Ainda não existem programas de formação.</p>
        ) : (
          <div className="space-y-4">
            {(programs ?? []).map((program: any) => {
              const programEnrollments = enrollmentsByProgram.get(program.id) ?? []
              const completed = programEnrollments.filter((item) => item.status === 'completed').length
              return (
                <article key={program.id} className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500">{program.program_code} · {program.delivery_mode}</p>
                      <h3 className="mt-1 font-semibold text-slate-950">{program.title}</h3>
                      {program.description && <p className="mt-2 max-w-3xl whitespace-pre-wrap text-sm text-slate-600">{program.description}</p>}
                      <p className="mt-2 text-xs text-slate-500">
                        {program.starts_at ? new Date(program.starts_at).toLocaleString('pt-AO', { dateStyle: 'medium', timeZone: clientTimeZone }) : 'Sem data de início'}
                        {program.ends_at ? ` — ${new Date(program.ends_at).toLocaleString('pt-AO', { dateStyle: 'medium', timeZone: clientTimeZone })}` : ''}
                        {program.capacity ? ` · Capacidade ${program.capacity}` : ''}
                      </p>
                    </div>
                    <span className="rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700">{program.status}</span>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-500">
                    <span>{programEnrollments.length} inscrições</span>
                    <span>{completed} concluídas</span>
                  </div>

                  <AcademyProgramStatusControl
                    programId={program.id}
                    status={program.status}
                    canOperate={canWrite}
                    canApprove={canApprove}
                  />

                  {canWrite && program.status === 'published' && (
                    <AcademyEnrolmentForm clientId={clientId} programId={program.id} employees={employeeOptions} />
                  )}

                  {programEnrollments.length > 0 && (
                    <div className="mt-5 border-t border-slate-100 pt-4">
                      <h4 className="text-sm font-semibold text-slate-900">Inscrições</h4>
                      <ul className="mt-3 divide-y divide-slate-100">
                        {programEnrollments.map((enrollment: any) => {
                          const employee = employees?.find((candidate: any) => candidate.id === enrollment.employee_id)
                          return (
                            <li key={enrollment.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                              <div>
                                <p className="text-sm font-medium text-slate-800">{employee ? `${employee.employee_number} — ${employee.first_name} ${employee.last_name}` : enrollment.employee_id}</p>
                                <p className="mt-1 text-xs text-slate-500">{enrollment.status} · {Number(enrollment.progress_percent)}%</p>
                              </div>
                              <AcademyEnrolmentStatusControl
                                enrolmentId={enrollment.id}
                                status={enrollment.status}
                                progress={Number(enrollment.progress_percent)}
                                canOperate={canWrite}
                              />
                            </li>
                          )
                        })}
                      </ul>
                    </div>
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
