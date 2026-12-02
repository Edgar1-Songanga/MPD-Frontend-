'use client'

import { useState, type FormEvent } from 'react'

export function EmployeeCreateForm({ clientId }: { clientId: string }) {
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    setSaving(true)
    setMessage('')
    setError(false)

    const form = new FormData(formElement)
    const payload = {
      clientId,
      employeeNumber: String(form.get('employeeNumber') ?? ''),
      firstName: String(form.get('firstName') ?? ''),
      lastName: String(form.get('lastName') ?? ''),
      workEmail: String(form.get('workEmail') ?? ''),
      phone: String(form.get('phone') ?? ''),
      department: String(form.get('department') ?? ''),
      jobTitle: String(form.get('jobTitle') ?? ''),
      startDate: String(form.get('startDate') ?? ''),
    }

    try {
      const response = await fetch('/api/workforce/employees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Não foi possível criar o registo.')
      setMessage('Registo criado com sucesso.')
      formElement.reset()
    } catch (cause) {
      setError(true)
      setMessage(cause instanceof Error ? cause.message : 'Não foi possível criar o registo.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 md:grid-cols-2">
      <h2 className="md:col-span-2 text-base font-semibold text-slate-950">Novo registo de colaborador do cliente</h2>
      <label className="text-xs text-slate-600">Número de colaborador<input name="employeeNumber" required maxLength={40} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
      <label className="text-xs text-slate-600">Data de início<input name="startDate" type="date" required className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
      <label className="text-xs text-slate-600">Nome<input name="firstName" required maxLength={100} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
      <label className="text-xs text-slate-600">Apelido<input name="lastName" required maxLength={100} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
      <label className="text-xs text-slate-600">Email profissional<input name="workEmail" type="email" maxLength={254} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
      <label className="text-xs text-slate-600">Telefone<input name="phone" maxLength={40} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
      <label className="text-xs text-slate-600">Departamento<input name="department" required maxLength={120} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
      <label className="text-xs text-slate-600">Função<input name="jobTitle" required maxLength={120} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
      <div className="md:col-span-2 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={saving} className="rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
          {saving ? 'A guardar…' : 'Criar registo'}
        </button>
        {message && <p role="status" className={error ? 'text-sm text-red-700' : 'text-sm text-emerald-700'}>{message}</p>}
      </div>
    </form>
  )
}
