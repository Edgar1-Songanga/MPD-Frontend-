import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getPlatformAdminContext } from '@/lib/platform/auth'

export default async function ClientsDirectoryPage() {
  const context = await getPlatformAdminContext()
  if (!context) redirect('/unauthorized')

  const supabase = await createClient() as any
  const { data: clients, error } = await supabase
    .from('client_organizations')
    .select('id, display_name, slug, status, created_at')
    .order('display_name', { ascending: true })
    .limit(500)

  if (error) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h1 className="text-xl font-semibold text-slate-950">Clientes</h1>
        <p className="mt-2 text-sm text-slate-600">A estrutura de clientes ainda não está disponível nesta base de dados.</p>
      </section>
    )
  }

  return (
    <section className="mx-auto max-w-6xl space-y-6">
      <div>
        <p className="text-sm font-medium text-slate-500">Operação de serviços</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Clientes</h1>
        <p className="mt-2 text-sm text-slate-600">Acede apenas às organizações para as quais tens autorização ou atribuição activa.</p>
        {context.permissions.has('clients.manage') && (
          <Link href="/clients/new" className="mt-4 inline-flex rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white">
            Registar novo cliente
          </Link>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {(clients ?? []).length === 0 ? (
          <p className="p-6 text-sm text-slate-500">Não existem organizações disponíveis para a tua conta.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {(clients ?? []).map((client: any) => (
              <li key={client.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
                <div>
                  <h2 className="font-semibold text-slate-950">{client.display_name}</h2>
                  <p className="mt-1 text-xs text-slate-500">{client.slug} · {client.status}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/clients/${client.id}`}
                    className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
                  >
                    Abrir cliente
                  </Link>
                  <Link
                    href={`/clients/${client.id}/workforce`}
                    className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
                  >
                    Workforce
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
