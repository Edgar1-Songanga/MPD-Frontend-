'use client'

import { useState, type FormEvent } from 'react'

type EmployeeOption = { id: string; employeeNumber: string; name: string }

export function AttendanceCreateForm({
  clientId,
  employees,
}: {
  clientId: string
  employees: EmployeeOption[]
}) {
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
    const clockInValue = String(form.get('clockIn') ?? '')
    const clockOutValue = String(form.get('clockOut') ?? '')
    const payload = {
      clientId,
      employeeId: String(form.get('employeeId') ?? ''),
      workDate: String(form.get('workDate') ?? ''),
      clockIn: clockInValue ? new Date(clockInValue).toISOString() : null,
      clockOut: clockOutValue ? new Date(clockOutValue).toISOString() : null,
      breakMinutes: Number(form.get('breakMinutes') ?? 0),
      attendanceStatus: String(form.get('attendanceStatus') ?? ''),
      notes: String(form.get('notes') ?? ''),
    }

    try {
      const response = await fetch('/api/workforce/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Não foi possível guardar a assiduidade.')
      setMessage('Registo de assiduidade guardado.')
      formElement.reset()
    } catch (cause) {
      setError(true)
      setMessage(cause instanceof Error ? cause.message : 'Não foi possível guardar a assiduidade.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 md:grid-cols-2">
      <h2 className="md:col-span-2 text-base font-semibold text-slate-950">Novo registo de assiduidade</h2>
      <label className="text-xs text-slate-600">Colaborador
        <select name="employeeId" required defaultValue="" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
          <option value="" disabled>Seleccionar colaborador</option>
          {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.employeeNumber} — {employee.name}</option>)}
        </select>
      </label>
      <label className="text-xs text-slate-600">Data<input name="workDate" type="date" required className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
      <label className="text-xs text-slate-600">Entrada<input name="clockIn" type="datetime-local" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
      <label className="text-xs text-slate-600">Saída<input name="clockOut" type="datetime-local" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
      <label className="text-xs text-slate-600">Intervalo (minutos)<input name="breakMinutes" type="number" min="0" max="1440" defaultValue="0" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
      <label className="text-xs text-slate-600">Estado
        <select name="attendanceStatus" defaultValue="present" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
          <option value="present">Presente</option>
          <option value="absent">Ausente</option>
          <option value="leave">Licença</option>
          <option value="remote">Remoto</option>
          <option value="holiday">Feriado</option>
        </select>
      </label>
      <label className="md:col-span-2 text-xs text-slate-600">Notas<textarea name="notes" maxLength={1000} rows={2} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
      <div className="md:col-span-2 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={saving || employees.length === 0} className="rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
          {saving ? 'A guardar…' : 'Guardar assiduidade'}
        </button>
        {message && <p role="status" className={error ? 'text-sm text-red-700' : 'text-sm text-emerald-700'}>{message}</p>}
      </div>
    </form>
  )
}
