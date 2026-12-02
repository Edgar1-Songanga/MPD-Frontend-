'use client'

import { useState } from 'react'

export function AutomationApprovalControl({ approvalId }: { approvalId: string }) {
  const [pending, setPending] = useState<'approved' | 'rejected' | null>(null)
  const [error, setError] = useState('')

  async function decide(decision: 'approved' | 'rejected') {
    if (pending) return
    setPending(decision)
    setError('')
    try {
      const response = await fetch(`/api/internal/automation/approvals/${approvalId}/decision`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) {
        setError(result?.error ?? 'Não foi possível decidir a aprovação.')
        return
      }
      window.location.reload()
    } catch {
      setError('Não foi possível contactar o serviço de aprovações.')
    } finally {
      setPending(null)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" disabled={pending !== null} onClick={() => decide('approved')} className="rounded-md bg-slate-950 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50">
        {pending === 'approved' ? 'A aprovar…' : 'Aprovar'}
      </button>
      <button type="button" disabled={pending !== null} onClick={() => decide('rejected')} className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-50">
        {pending === 'rejected' ? 'A rejeitar…' : 'Rejeitar'}
      </button>
      {error && <p role="alert" className="w-full text-xs text-red-700">{error}</p>}
    </div>
  )
}
