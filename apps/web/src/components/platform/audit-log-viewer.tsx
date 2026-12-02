'use client'

import { useCallback, useEffect, useState } from 'react'

interface AuditEvent {
  id: string
  actor_user_id: string | null
  action: string
  resource_type: string
  resource_id: string | null
  outcome: string
  metadata: Record<string, unknown>
  correlation_id: string | null
  created_at: string
}

export function AuditLogViewer() {
  const [events, setEvents] = useState<AuditEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/platform/audit-logs?limit=100', { cache: 'no-store' })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error ?? 'Não foi possível carregar a auditoria.')
      setEvents(payload.events ?? [])
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Erro ao carregar a auditoria.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <div>
          <h2 className="font-semibold text-slate-900">Eventos registados</h2>
          <p className="mt-1 text-xs text-slate-500">Últimos {events.length} eventos, até ao limite de 100.</p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 disabled:opacity-60"
        >
          Actualizar
        </button>
      </div>

      {error && <p role="alert" className="m-5 rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {loading ? (
        <p className="p-5 text-sm text-slate-500">A carregar os eventos…</p>
      ) : events.length === 0 ? (
        <p className="p-5 text-sm text-slate-500">Ainda não existem eventos de auditoria registados.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">Data</th>
                <th className="px-5 py-3 font-medium">Operação</th>
                <th className="px-5 py-3 font-medium">Recurso</th>
                <th className="px-5 py-3 font-medium">Resultado</th>
                <th className="px-5 py-3 font-medium">Responsável</th>
                <th className="px-5 py-3 font-medium">Correlação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {events.map((event) => (
                <tr key={event.id}>
                  <td className="whitespace-nowrap px-5 py-4 text-slate-600">
                    {new Date(event.created_at).toLocaleString('pt-PT')}
                  </td>
                  <td className="px-5 py-4 font-medium text-slate-800">{event.action}</td>
                  <td className="px-5 py-4 text-slate-600">
                    {event.resource_type}
                    {event.resource_id ? <span className="block text-xs text-slate-400">{event.resource_id}</span> : null}
                  </td>
                  <td className="px-5 py-4 text-slate-600">{event.outcome}</td>
                  <td className="px-5 py-4 font-mono text-xs text-slate-500">{event.actor_user_id ?? 'Sistema'}</td>
                  <td className="px-5 py-4 font-mono text-xs text-slate-500">{event.correlation_id ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
