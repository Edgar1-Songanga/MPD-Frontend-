import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getPlatformAdminContext } from '@/lib/platform/auth'
import { createClient } from '@/lib/supabase/server'

type Props = {
  params: Promise<{ id: string; module: string }>
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const modules: Record<string, {
  title: string
  permission: string
  operationKey?: string
  description: string
}> = {
  overview: {
    title: 'Visão geral',
    permission: 'platform.company.read',
    description: 'Resumo institucional e estado de acesso.',
  },
  workforce: {
    title: 'Gestão de pessoas',
    permission: 'workforce.read',
    operationKey: 'workforce',
    description: 'Registos e operações de gestão de pessoas.',
  },
  academy: {
    title: 'Formação',
    permission: 'academy.read',
    operationKey: 'academy',
    description: 'Formação, cursos e registos de aprendizagem.',
  },
  billing: {
    title: 'Facturação',
    permission: 'billing.read',
    operationKey: 'billing',
    description: 'Facturação e operações financeiras.',
  },
  incidents: {
    title: 'Incidentes',
    permission: 'incidents.read',
    operationKey: 'incidents',
    description: 'Registo, acompanhamento e resolução de incidentes.',
  },
  offshore: {
    title: 'Operações externas',
    permission: 'offshore.read',
    operationKey: 'offshore',
    description: 'Atribuições e acompanhamento de operações externas.',
  },
  compliance: {
    title: 'Conformidade',
    permission: 'compliance.read',
    operationKey: 'compliance',
    description: 'Controlos, registos e relatórios de conformidade.',
  },
  settings: {
    title: 'Configuração institucional',
    permission: 'platform.company.read',
    operationKey: 'company_configuration',
    description: 'Parâmetros institucionais da plataforma.',
  },
}

export default async function WorkspaceModulePage({ params }: Props) {
  const { id, module } = await params
  if (!uuidPattern.test(id) || id !== '00000000-0000-4000-8000-000000000001') notFound()

  const configuration = modules[module]
  if (!configuration) notFound()

  let context
  try {
    context = await getPlatformAdminContext()
  } catch {
    redirect('/unauthorized')
  }
  if (!context) redirect('/login')
  if (!context.permissions.has(configuration.permission)) redirect('/unauthorized')

  if (module === 'settings') redirect('/platform/company')

  if (module === 'overview') {
    const supabase = await createClient()
    const { data: company, error } = await supabase
      .from('platform_company')
      .select('legal_name, display_name, jurisdiction, base_currency, timezone, company_status')
      .single()

    if (error || !company) notFound()

    return (
      <section className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold text-slate-950">{configuration.title}</h1>
          <p className="mt-2 text-sm text-slate-600">{configuration.description}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">{company.display_name}</h2>
          <p className="mt-1 text-sm text-slate-600">{company.legal_name}</p>
          <dl className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div><dt className="text-xs text-slate-500">Jurisdição</dt><dd className="mt-1 text-sm font-medium">{company.jurisdiction}</dd></div>
            <div><dt className="text-xs text-slate-500">Moeda base</dt><dd className="mt-1 text-sm font-medium">{company.base_currency}</dd></div>
            <div><dt className="text-xs text-slate-500">Fuso horário</dt><dd className="mt-1 text-sm font-medium">{company.timezone}</dd></div>
            <div><dt className="text-xs text-slate-500">Estado</dt><dd className="mt-1 text-sm font-medium">{company.company_status}</dd></div>
          </dl>
        </div>
        <Link href="/platform/operations" className="text-sm font-medium text-slate-700 underline underline-offset-4">
          Consultar controlo operacional
        </Link>
      </section>
    )
  }

  const supabase = await createClient()
  const { data: operation, error } = await supabase
    .from('platform_operation_controls')
    .select('operational_state, implementation_state, is_critical, maintenance_message')
    .eq('operation_key', configuration.operationKey!)
    .maybeSingle()

  if (error || !operation) notFound()

  const ready = operation.implementation_state === 'available'
  const active = operation.operational_state === 'enabled' && ready

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-950">{configuration.title}</h1>
        <p className="mt-2 text-sm text-slate-600">{configuration.description}</p>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <p className="text-sm font-medium text-slate-900">
          Estado: {operation.operational_state === 'enabled'
            ? 'Activo'
            : operation.operational_state === 'read_only'
              ? 'Só leitura'
              : operation.operational_state === 'maintenance'
                ? 'Em manutenção'
                : 'Desactivado'}
        </p>
        <p className="mt-2 text-sm text-slate-600">
          Implementação: {ready ? 'Validada' : operation.implementation_state === 'planned' ? 'Planeada' : 'Em desenvolvimento'}
        </p>
        {operation.maintenance_message && (
          <p className="mt-3 rounded-md bg-amber-50 p-3 text-sm text-amber-800">{operation.maintenance_message}</p>
        )}
        {!active && (
          <p className="mt-4 text-sm text-slate-600">
            Este módulo permanece indisponível até a implementação do backend, persistência,
            autorização e testes ser concluída e validada.
          </p>
        )}
      </div>
      <Link href="/platform/operations" className="text-sm font-medium text-slate-700 underline underline-offset-4">
        Ver controlo operacional
      </Link>
    </section>
  )
}
