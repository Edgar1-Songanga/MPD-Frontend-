import { redirect } from 'next/navigation'
import { getPlatformAdminContext } from '@/lib/platform/auth'
import { createClient } from '@/lib/supabase/server'
import { NotificationFeed } from '@/components/client/notification-feed'

export const dynamic = 'force-dynamic'

export default async function NotificationsPage() {
  const context = await getPlatformAdminContext()
  if (!context) redirect('/unauthorized')

  const supabase = await createClient() as any
  const { data, error } = await supabase
    .from('client_notifications')
    .select('id, title, body, notification_type, resource_type, resource_id, read_at, created_at')
    .eq('recipient_user_id', context.user.id)
    .order('created_at', { ascending: false })
    .limit(50)

  if (error) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h1 className="text-xl font-semibold text-slate-950">Notificações</h1>
        <p className="mt-2 text-sm text-slate-600">O serviço de notificações ficará disponível após a validação da migração correspondente.</p>
      </section>
    )
  }

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <div>
        <p className="text-sm font-medium text-slate-500">Centro de controlo</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Notificações</h1>
        <p className="mt-2 text-sm text-slate-600">Avisos gerados pelos processos automáticos e operações atribuídas.</p>
      </div>
      <NotificationFeed notifications={data ?? []} />
    </section>
  )
}
