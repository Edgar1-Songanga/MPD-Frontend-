'use client'

import { useState } from 'react'
import type { FormEvent } from 'react'

type EmployeeOption = { id: string; employeeNumber: string; name: string }

export function PayrollPeriodForm({ clientId }: { clientId: string }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    const form = new FormData(event.currentTarget)
    try {
      const response = await fetch('/api/payroll/periods', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          clientId,
          periodCode: String(form.get('periodCode') ?? ''),
          startsOn: String(form.get('startsOn') ?? ''),
          endsOn: String(form.get('endsOn') ?? ''),
          currencyCode: String(form.get('currencyCode') ?? 'AOA'),
        }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) {
        setError(result?.error ?? 'Não foi possível criar o período.')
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
    <form onSubmit={submit} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 md:grid-cols-2">
      <h2 className="md:col-span-2 text-base font-semibold text-slate-950">Novo período de processamento</h2>
      <label className="text-xs text-slate-600">Código do período<input name="periodCode" required maxLength={40} placeholder="2026-12" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
      <label className="text-xs text-slate-600">Moeda (ISO 4217)<input name="currencyCode" required defaultValue="AOA" maxLength={3} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm uppercase" /></label>
      <label className="text-xs text-slate-600">Início<input name="startsOn" type="date" required className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
      <label className="text-xs text-slate-600">Fim<input name="endsOn" type="date" required className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
      {error && <p role="alert" className="md:col-span-2 text-sm text-red-700">{error}</p>}
      <button type="submit" disabled={saving} className="w-fit rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
        {saving ? 'A guardar…' : 'Criar período'}
      </button>
    </form>
  )
}

export function PayrollItemForm({
  clientId,
  periodId,
  employees,
}: {
  clientId: string
  periodId: string
  employees: EmployeeOption[]
}) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    const form = new FormData(event.currentTarget)
    try {
      const response = await fetch('/api/payroll/items', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          clientId,
          periodId,
          employeeId: String(form.get('employeeId') ?? ''),
          itemCode: String(form.get('itemCode') ?? ''),
          itemType: String(form.get('itemType') ?? ''),
          amountMinor: String(form.get('amountMinor') ?? ''),
          description: String(form.get('description') ?? ''),
        }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) {
        setError(result?.error ?? 'Não foi possível guardar a rubrica.')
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
    <form onSubmit={submit} className="mt-4 grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 md:grid-cols-2">
      <h4 className="md:col-span-2 text-sm font-semibold text-slate-900">Adicionar rubrica</h4>
      <label className="text-xs text-slate-600">Colaborador
        <select name="employeeId" required defaultValue="" className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
          <option value="" disabled>Seleccionar colaborador</option>
          {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.employeeNumber} — {employee.name}</option>)}
        </select>
      </label>
      <label className="text-xs text-slate-600">Código da rubrica<input name="itemCode" required minLength={2} maxLength={80} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" placeholder="BASE, BONUS, DEDUCTION…" /></label>
      <label className="text-xs text-slate-600">Tipo
        <select name="itemType" defaultValue="earning" className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
          <option value="earning">Remuneração</option>
          <option value="deduction">Desconto</option>
          <option value="employer_contribution">Contribuição patronal</option>
        </select>
      </label>
      <label className="text-xs text-slate-600">Montante em unidade monetária mínima<input name="amountMinor" required inputMode="numeric" pattern="[0-9]+" maxLength={18} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" placeholder="Ex.: 1250000" /></label>
      <label className="md:col-span-2 text-xs text-slate-600">Descrição<textarea name="description" maxLength={500} rows={2} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" /></label>
      {error && <p role="alert" className="md:col-span-2 text-xs text-red-700">{error}</p>}
      <button type="submit" disabled={saving || employees.length === 0} className="w-fit rounded-md bg-slate-950 px-4 py-2 text-xs font-medium text-white disabled:opacity-50">
        {saving ? 'A guardar…' : 'Adicionar rubrica'}
      </button>
    </form>
  )
}

export function PayrollPeriodStatusControl({
  periodId,
  status,
  createdBy,
  actorId,
  canOperate,
  canApprove,
}: {
  periodId: string
  status: string
  createdBy: string | null
  actorId: string
  canOperate: boolean
  canApprove: boolean
}) {
  const available = status === 'draft'
    ? ['review', 'cancelled']
    : status === 'review'
      ? ['draft', 'cancelled', ...(canApprove && createdBy !== actorId ? ['approved'] : [])]
      : []
  const [nextStatus, setNextStatus] = useState(available[0] ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  if (!canOperate || available.length === 0) return null

  const labels: Record<string, string> = {
    draft: 'Devolver a rascunho',
    review: 'Enviar para revisão',
    approved: 'Aprovar',
    cancelled: 'Cancelar',
  }

  async function submit() {
    if (!nextStatus || saving) return
    setSaving(true)
    setError('')
    try {
      const response = await fetch(`/api/payroll/periods/${periodId}/status`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) {
        setError(result?.error ?? 'Não foi possível alterar o estado.')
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
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <label className="sr-only" htmlFor={`payroll-status-${periodId}`}>Novo estado do período</label>
      <select id={`payroll-status-${periodId}`} value={nextStatus} onChange={(event) => setNextStatus(event.target.value)} className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs">
        {available.map((value) => <option key={value} value={value}>{labels[value] ?? value}</option>)}
      </select>
      <button type="button" onClick={submit} disabled={saving || !nextStatus} className="rounded-md bg-slate-950 px-3 py-2 text-xs font-medium text-white disabled:opacity-50">
        {saving ? 'A guardar…' : 'Actualizar estado'}
      </button>
      {status === 'review' && canApprove && createdBy === actorId && (
        <span className="text-xs text-amber-700">A aprovação exige um segundo operador.</span>
      )}
      {error && <p role="alert" className="w-full text-xs text-red-700">{error}</p>}
    </div>
  )
}
