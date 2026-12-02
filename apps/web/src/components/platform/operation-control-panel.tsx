'use client'

import { useCallback, useEffect, useState } from 'react'

type OperationalState = 'enabled' | 'read_only' | 'maintenance' | 'disabled'

interface OperationControl {
  operation_key: string
  display_name: string
  description: string
  operational_state: OperationalState
  implementation_state: 'available' | 'in_development' | 'planned'
  is_critical: boolean
  maintenance_message: string | null
  updated_at: string
}

interface Props {
  canManage: boolean
}

const states: { value: OperationalState; label: string }[] = [
  { value: 'enabled', label: 'Activo' },
  { value: 'read_only', label: 'Só leitura' },
  { value: 'maintenance', label: 'Manutenção' },
  { value: 'disabled', label: 'Desactivado' },
]

export function OperationControlPanel({ canManage }: Props) {
  const [operations, setOperations] = useState<OperationControl[]>([])
  const [drafts, setDrafts] = useState<Record<string, { state: OperationalState; message: string }>>({})
  const [loading, setLoading] = useState(true)
  const [savingKey, setSavingKey] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/platform/operations', { cache: 'no-store' })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error ?? 'Não foi possível carregar os controlos operacionais.')

      const rows: OperationControl[] = payload.operations ?? []
      setOperations(rows)
      setDrafts(Object.fromEntries(rows.map((row) => [
        row.operation_key,
        { state: row.operational_state, message: row.maintenance_message ?? '' },
      ])))
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Erro ao carregar os controlos.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  function updateDraft(key: string, patch: Partial<{ state: OperationalState; message: string }>) {
    setDrafts((current) => ({
      ...current,
      [key]: { ...current[key], ...patch },
    }))
  }

  async function save(operation: OperationControl) {
    const draft = drafts[operation.operation_key]
    if (!draft) return

    setSavingKey(operation.operation_key)
    setError('')
    setNotice('')

    try {
      const response = await fetch('/api/platform/operations', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          operationKey: operation.operation_key,
          state: draft.state,
          maintenanceMessage: draft.message,
        }),
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error ?? 'A alteração do estado foi recusada.')

      setNotice(`O estado de ${operation.display_name} foi actualizado e registado na auditoria.`)
      await load()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Erro ao actualizar a operação.')
    } finally {
      setSavingKey('')
    }
  }

  if (loading) return <p className="text-sm text-slate-500">A carregar o estado operacional…</p>

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold text-slate-900">Regras de controlo</h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>Serviços críticos de identidade, administração, auditoria e configuração não podem ser suspensos por esta consola.</li>
          <li>Um módulo em desenvolvimento não pode ser activado antes da validação da sua implementação.</li>
          <li>O modo de manutenção exige uma mensagem e todas as alterações ficam registadas na auditoria.</li>
        </ul>
      </div>

      {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-md bg-green-50 p-3 text-sm text-green-800">{notice}</p>}

      <div className="grid gap-4 xl:grid-cols-2">
        {operations.map((operation) => {
          const draft = drafts[operation.operation_key]
          const ready = operation.implementation_state === 'available'
          const locked = operation.is_critical || !ready || !canManage
          const changed = draft && (
            draft.state !== operation.operational_state ||
            draft.message !== (operation.maintenance_message ?? '')
          )

          return (
            <section key={operation.operation_key} className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-slate-900">{operation.display_name}</h3>
                  <p className="mt-1 text-sm text-slate-600">{operation.description}</p>
                </div>
                {operation.is_critical ? (
                  <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700">Crítico</span>
                ) : (
                  <span className={ready
                    ? 'shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-xs text-emerald-700'
                    : 'shrink-0 rounded-full bg-amber-50 px-2.5 py-1 text-xs text-amber-700'}>
                    {ready ? 'Implementação validada' : 'Em desenvolvimento'}
                  </span>
                )}
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_1fr]">
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-500">Estado operacional</span>
                  <select
                    value={draft?.state ?? operation.operational_state}
                    disabled={locked || savingKey === operation.operation_key}
                    onChange={(event) => updateDraft(operation.operation_key, { state: event.target.value as OperationalState })}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                  >
                    {states.map((state) => (
                      <option key={state.value} value={state.value}>{state.label}</option>
                    ))}
                  </select>
                </label>
                <div>
                  <span className="mb-1 block text-xs font-medium text-slate-500">Última alteração</span>
                  <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600">
                    {new Date(operation.updated_at).toLocaleString('pt-PT')}
                  </p>
                </div>
              </div>

              {draft?.state === 'maintenance' && (
                <label className="mt-3 block">
                  <span className="mb-1 block text-xs font-medium text-slate-500">Mensagem de manutenção</span>
                  <textarea
                    maxLength={500}
                    value={draft.message}
                    disabled={locked || savingKey === operation.operation_key}
                    onChange={(event) => updateDraft(operation.operation_key, { message: event.target.value })}
                    className="min-h-20 w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                    placeholder="Indica o motivo e a informação apresentada aos utilizadores."
                  />
                </label>
              )}

              {canManage && !operation.is_critical && ready && (
                <div className="mt-4 flex justify-end">
                  <button
                    type="button"
                    onClick={() => void save(operation)}
                    disabled={!changed || savingKey === operation.operation_key}
                    className="rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
                  >
                    {savingKey === operation.operation_key ? 'A guardar…' : 'Guardar estado'}
                  </button>
                </div>
              )}

              {!ready && (
                <p className="mt-3 text-xs text-amber-700">
                  O controlo de activação permanece bloqueado até o backend deste módulo estar implementado e validado.
                </p>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
