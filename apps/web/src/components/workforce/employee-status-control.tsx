'use client'

import { useState } from 'react'

const transitions: Record<string, string[]> = {
  draft: ['active'],
  active: ['on_leave', 'suspended', 'terminated'],
  on_leave: ['active', 'suspended', 'terminated'],
  suspended: ['active', 'terminated'],
  terminated: [],
}

const labels: Record<string, string> = {
  draft: 'Rascunho',
  active: 'Activo',
  on_leave: 'Em licença',
  suspended: 'Suspenso',
  terminated: 'Terminado',
}

export function EmployeeStatusControl({
  clientId,
  employeeId,
  status,
}: {
  clientId: string
  employeeId: string
  status: string
}) {
  const available = transitions[status] ?? []
  const [nextStatus, setNextStatus] = useState(available[0] ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  if (available.length === 0) {
    return <span className="text-xs text-slate-400">Sem transições</span>
  }

  async function update() {
    if (!nextStatus || saving) return
    setSaving(true)
    setError('')
    try {
      const response = await fetch('/api/workforce/employees', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ clientId, employeeId, employmentStatus: nextStatus }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) {
        setError(result?.error ?? 'Não foi possível actualizar o estado.')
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
    <div className="flex min-w-[180px] flex-col gap-1">
      <div className="flex items-center gap-1">
        <label className="sr-only" htmlFor={`employee-status-${employeeId}`}>Novo estado do colaborador</label>
        <select
          id={`employee-status-${employeeId}`}
          value={nextStatus}
          onChange={(event) => setNextStatus(event.target.value)}
          className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
        >
          {available.map((value) => <option key={value} value={value}>{labels[value] ?? value}</option>)}
        </select>
        <button
          type="button"
          disabled={saving || !nextStatus}
          onClick={update}
          className="rounded-md bg-slate-950 px-2 py-1.5 text-xs font-medium text-white disabled:opacity-50"
        >
          {saving ? '…' : 'Aplicar'}
        </button>
      </div>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </div>
  )
}
