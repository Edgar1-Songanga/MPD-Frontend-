'use client'

import { useState } from 'react'

const labels: Record<string, string> = {
  triaged: 'Em triagem',
  in_progress: 'Em execução',
  waiting_client: 'A aguardar o cliente',
  awaiting_approval: 'A aguardar aprovação',
  completed: 'Concluído',
  rejected: 'Recusado',
  cancelled: 'Cancelado',
}

const transitions: Record<string, string[]> = {
  submitted: ['triaged', 'rejected'],
  triaged: ['in_progress', 'waiting_client', 'awaiting_approval', 'rejected'],
  in_progress: ['waiting_client', 'awaiting_approval', 'completed', 'rejected'],
  waiting_client: ['triaged', 'in_progress', 'cancelled'],
  awaiting_approval: ['in_progress', 'rejected'],
}

export function RequestStatusControl({
  requestId,
  status,
  canOperate,
  canApprove,
}: {
  requestId: string
  status: string
  canOperate: boolean
  canApprove: boolean
}) {
  const available = (transitions[status] ?? []).filter((next) =>
    status !== 'awaiting_approval' || canApprove
  )
  const [nextStatus, setNextStatus] = useState(available[0] ?? '')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  if (!canOperate || available.length === 0) return null

  async function submit() {
    if (!nextStatus || saving) return
    setSaving(true)
    setError('')
    try {
      const response = await fetch(`/api/internal/client-requests/${requestId}/status`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: nextStatus, note }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) {
        setError(result?.error ?? 'Não foi possível actualizar o pedido.')
        return
      }
      window.location.reload()
    } catch {
      setError('Não foi possível contactar o serviço.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex min-w-[220px] flex-col gap-2 sm:items-end">
      <div className="flex w-full gap-2 sm:w-auto">
        <label className="sr-only" htmlFor={`request-status-${requestId}`}>Novo estado</label>
        <select
          id={`request-status-${requestId}`}
          value={nextStatus}
          onChange={(event) => setNextStatus(event.target.value)}
          className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-2 text-xs text-slate-800"
        >
          {available.map((value) => <option key={value} value={value}>{labels[value] ?? value}</option>)}
        </select>
        <button
          type="button"
          disabled={!nextStatus || saving}
          onClick={submit}
          className="rounded-md bg-slate-950 px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
        >
          {saving ? 'A guardar…' : 'Actualizar'}
        </button>
      </div>
      <label className="sr-only" htmlFor={`request-note-${requestId}`}>Nota operacional</label>
      <input
        id={`request-note-${requestId}`}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        maxLength={2000}
        placeholder="Nota interna opcional"
        className="w-full rounded-md border border-slate-200 px-2 py-1.5 text-xs sm:max-w-[280px]"
      />
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </div>
  )
}
