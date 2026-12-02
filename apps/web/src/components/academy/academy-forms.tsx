'use client'

import { useState } from 'react'
import type { FormEvent } from 'react'
import type { FormEvent } from 'react'

type EmployeeOption = { id: string; employeeNumber: string; name: string }

export function AcademyProgramForm({ clientId }: { clientId: string }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    const form = new FormData(event.currentTarget)
    const startsValue = String(form.get('startsAt') ?? '')
    const endsValue = String(form.get('endsAt') ?? '')
    try {
      const response = await fetch('/api/academy/programs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          clientId,
          programCode: String(form.get('programCode') ?? ''),
          title: String(form.get('title') ?? ''),
          description: String(form.get('description') ?? ''),
          deliveryMode: String(form.get('deliveryMode') ?? 'in_person'),
          startsAt: startsValue ? new Date(startsValue).toISOString() : null,
          endsAt: endsValue ? new Date(endsValue).toISOString() : null,
          capacity: String(form.get('capacity') ?? '') || null,
        }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) {
        setError(result?.error ?? 'Não foi possível criar o programa.')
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
      <h2 className="md:col-span-2 text-base font-semibold text-slate-950">Novo programa de formação</h2>
      <label className="text-xs text-slate-600">Código<input name="programCode" required minLength={2} maxLength={80} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
      <label className="text-xs text-slate-600">Título<input name="title" required minLength={2} maxLength={180} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
      <label className="text-xs text-slate-600">Modalidade
        <select name="deliveryMode" defaultValue="in_person" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
          <option value="online">Online</option>
          <option value="in_person">Presencial</option>
          <option value="hybrid">Híbrido</option>
        </select>
      </label>
      <label className="text-xs text-slate-600">Capacidade máxima<input name="capacity" type="number" min="1" max="100000" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" placeholder="Sem limite definido" /></label>
      <label className="text-xs text-slate-600">Início<input name="startsAt" type="datetime-local" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
      <label className="text-xs text-slate-600">Fim<input name="endsAt" type="datetime-local" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
      <label className="md:col-span-2 text-xs text-slate-600">Descrição<textarea name="description" maxLength={5000} rows={3} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
      {error && <p role="alert" className="md:col-span-2 text-sm text-red-700">{error}</p>}
      <button type="submit" disabled={saving} className="w-fit rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{saving ? 'A guardar…' : 'Criar programa em rascunho'}</button>
    </form>
  )
}

export function AcademyEnrolmentForm({
  clientId,
  programId,
  employees,
}: {
  clientId: string
  programId: string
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
      const response = await fetch('/api/academy/enrollments', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          clientId,
          programId,
          employeeId: String(form.get('employeeId') ?? ''),
        }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) {
        setError(result?.error ?? 'Não foi possível inscrever o colaborador.')
        return
      }
      window.location.reload()
    } catch {
      setError('Não foi possível contactar o serviço.')
    } finally {
      setSaving(false)
    }
  }

  if (employees.length === 0) return <p className="mt-3 text-xs text-slate-500">Não existem colaboradores activos disponíveis para inscrição.</p>

  return (
    <form onSubmit={submit} className="mt-4 flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
      <label className="min-w-[240px] flex-1 text-xs text-slate-600">Colaborador
        <select name="employeeId" required defaultValue="" className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
          <option value="" disabled>Seleccionar colaborador</option>
          {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.employeeNumber} — {employee.name}</option>)}
        </select>
      </label>
      <button type="submit" disabled={saving} className="rounded-md bg-slate-950 px-4 py-2 text-xs font-medium text-white disabled:opacity-50">{saving ? 'A inscrever…' : 'Inscrever colaborador'}</button>
      {error && <p role="alert" className="w-full text-xs text-red-700">{error}</p>}
    </form>
  )
}

export function AcademyProgramStatusControl({
  programId,
  status,
  canOperate,
  canApprove,
}: {
  programId: string
  status: string
  canOperate: boolean
  canApprove: boolean
}) {
  const available = status === 'draft'
    ? [...(canApprove ? ['published'] : []), 'cancelled']
    : status === 'published' && canApprove ? ['archived'] : []
  const [nextStatus, setNextStatus] = useState(available[0] ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  if (!canOperate || available.length === 0) return null

  const labels: Record<string, string> = { published: 'Publicar', archived: 'Arquivar', cancelled: 'Cancelar' }

  async function submit() {
    if (!nextStatus || saving) return
    setSaving(true)
    setError('')
    try {
      const response = await fetch(`/api/academy/programs/${programId}/status`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) {
        setError(result?.error ?? 'Não foi possível alterar o programa.')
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
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <select value={nextStatus} onChange={(event) => setNextStatus(event.target.value)} className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs">
        {available.map((value) => <option key={value} value={value}>{labels[value] ?? value}</option>)}
      </select>
      <button type="button" onClick={submit} disabled={saving || !nextStatus} className="rounded-md bg-slate-950 px-3 py-2 text-xs font-medium text-white disabled:opacity-50">{saving ? 'A guardar…' : 'Actualizar programa'}</button>
      {status === 'draft' && !canApprove && <span className="text-xs text-slate-500">A publicação exige um aprovador.</span>}
      {error && <p role="alert" className="w-full text-xs text-red-700">{error}</p>}
    </div>
  )
}

export function AcademyEnrolmentStatusControl({
  enrolmentId,
  status,
  progress,
  canOperate,
}: {
  enrolmentId: string
  status: string
  progress: number
  canOperate: boolean
}) {
  const available = status === 'invited'
    ? ['enrolled','withdrawn']
    : status === 'enrolled'
      ? ['in_progress','withdrawn']
      : status === 'in_progress'
        ? ['in_progress','completed','withdrawn']
        : []
  const [nextStatus, setNextStatus] = useState(available[0] ?? '')
  const [nextProgress, setNextProgress] = useState(String(progress))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  if (!canOperate || available.length === 0) return null

  const labels: Record<string, string> = { enrolled: 'Inscrito', in_progress: 'Em formação', completed: 'Concluído', withdrawn: 'Desistiu' }

  async function submit() {
    if (!nextStatus || saving) return
    const progressValue = nextStatus === 'completed' ? 100 : ['in_progress','withdrawn'].includes(nextStatus) ? Number(nextProgress) : 0
    if (!Number.isFinite(progressValue) || progressValue < 0 || progressValue > 99 && nextStatus === 'in_progress') {
      setError('O progresso em curso deve estar entre 0 e 99%.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const response = await fetch(`/api/academy/enrollments/${enrolmentId}/status`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: nextStatus, progressPercent: progressValue }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) {
        setError(result?.error ?? 'Não foi possível actualizar a inscrição.')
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
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <select value={nextStatus} onChange={(event) => setNextStatus(event.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs">
        {available.map((value) => <option key={value} value={value}>{labels[value] ?? value}</option>)}
      </select>
      {nextStatus === 'in_progress' && (
        <label className="text-xs text-slate-600">Progresso %
          <input type="number" min="0" max="99" value={nextProgress} onChange={(event) => setNextProgress(event.target.value)} className="ml-2 w-16 rounded-md border border-slate-300 px-2 py-1" />
        </label>
      )}
      <button type="button" onClick={submit} disabled={saving || !nextStatus} className="rounded-md bg-slate-950 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50">{saving ? 'A guardar…' : 'Actualizar inscrição'}</button>
      {error && <p role="alert" className="w-full text-xs text-red-700">{error}</p>}
    </div>
  )
}
