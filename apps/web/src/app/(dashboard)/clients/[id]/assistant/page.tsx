import { redirect } from 'next/navigation'
import { requirePlatformPermission } from '@/lib/platform/auth'
import {
  requireClientOperatorAccess,
  ClientOperatorAuthorizationError,
  assertClientOperationEnabled,
  ClientOperationUnavailableError,
} from '@/lib/client/operators'
import { createClient } from '@/lib/supabase/server'
import { InternalAiChat } from '@/components/integrations/internal-ai-chat'

type Props = { params: Promise<{ id: string }> }

export const dynamic = 'force-dynamic'

export default async function ClientInternalAiPage({ params }: Props) {
  const { id: clientId } = await params
  try {
    await requirePlatformPermission('ai.use')
    await requireClientOperatorAccess(clientId, 'read')
  } catch (error) {
    if (error instanceof ClientOperatorAuthorizationError) redirect('/unauthorized')
    redirect('/unauthorized')
  }

  const supabase = await createClient() as any
  const { data: organization } = await supabase
    .from('client_organizations')
    .select('display_name')
    .eq('id', clientId)
    .maybeSingle()

  if (!organization) redirect('/unauthorized')

  try {
    await assertClientOperationEnabled('ai_assistant', 'write')
  } catch (error) {
    if (error instanceof ClientOperationUnavailableError) {
      return (
        <section className="mx-auto max-w-5xl space-y-4">
          <div>
            <p className="text-sm font-medium text-slate-500">{organization.display_name}</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Assistente interno</h1>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <p className="font-medium text-slate-900">A integração ainda não está activa</p>
            <p className="mt-2 text-sm text-slate-600">O cliente AI Core e o controlo operacional estão preparados, mas a utilização permanece bloqueada até registar o espaço Magestade, autorizar o emissor assinado e validar as regras de privacidade e segurança.</p>
          </div>
        </section>
      )
    }
    throw error
  }

  return (
    <section className="mx-auto max-w-5xl space-y-6">
      <div>
        <p className="text-sm font-medium text-slate-500">{organization.display_name}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Assistente interno</h1>
      </div>
      <InternalAiChat clientId={clientId} />
    </section>
  )
}
