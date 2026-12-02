'use client'

import { useState } from 'react'
import type { FormEvent } from 'react'

export function ContractActivationForm({ contractId }: { contractId: string }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    const form = new FormData(event.currentTarget)

    try {
      const response = await fetch(`/api/internal/contracts/${contractId}/activate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          signedAt: new Date(String(form.get('signedAt'))).toISOString(),
          signatureReference: String(form.get('signatureReference') ?? '').trim(),
        }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) {
        setError(result?.error ?? 'Não foi possível activar o contrato.')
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
    <form onSubmit={submit} className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
      <p className="text-sm font-medium text-slate-900">Confirmar assinatura do contrato</p>
      <p className="text-xs leading-5 text-slate-600">Só regista a activação depois de verificares a assinatura e guardares a evidência documental num repositório privado autorizado. Introduz aqui a referência exacta dessa evidência.</p>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-slate-700">Data e hora da assinatura</span>
        <input name="signedAt" type="datetime-local" required className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-slate-700">Referência da evidência assinada</span>
        <input name="signatureReference" required maxLength={500} className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" placeholder="Referência documental privada" />
      </label>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      <button type="submit" disabled={saving} className="rounded-md bg-slate-950 px-4 py-2 text-xs font-medium text-white disabled:opacity-50">
        {saving ? 'A activar…' : 'Confirmar e activar contrato'}
      </button>
    </form>
  )
}
