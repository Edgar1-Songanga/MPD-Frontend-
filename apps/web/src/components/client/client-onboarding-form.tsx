'use client'

import { useState } from 'react'
import type { FormEvent } from 'react'

type ServiceOption = { service_key: string; display_name: string; availability: string }

export function ClientOnboardingForm({ services }: { services: ServiceOption[] }) {
  const [serviceKeys, setServiceKeys] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<{ clientId: string; contractNumber: string } | null>(null)

  function toggleService(key: string, checked: boolean) {
    setServiceKeys((current) => checked
      ? [...current, key]
      : current.filter((item) => item !== key)
    )
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || serviceKeys.length === 0) return
    setSaving(true)
    setError('')

    const form = new FormData(event.currentTarget)
    const payload = {
      legalName: String(form.get('legalName') ?? ''),
      displayName: String(form.get('displayName') ?? ''),
      slug: String(form.get('slug') ?? ''),
      countryCode: String(form.get('countryCode') ?? 'AO'),
      timezone: String(form.get('timezone') ?? 'Africa/Luanda'),
      contractNumber: String(form.get('contractNumber') ?? ''),
      startsAt: String(form.get('startsAt') ?? '') || null,
      endsAt: String(form.get('endsAt') ?? '') || null,
      serviceKeys,
    }

    try {
      const response = await fetch('/api/internal/clients', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) {
        setError(result?.error ?? 'Não foi possível iniciar o onboarding.')
        return
      }
      setCreated({
        clientId: result.onboarding.client.id,
        contractNumber: result.onboarding.contract.contract_number,
      })
    } catch {
      setError('Não foi possível contactar o serviço.')
    } finally {
      setSaving(false)
    }
  }

  if (created) {
    return (
      <div className="rounded-xl border border-emerald-200 bg-white p-6">
        <p className="text-sm font-semibold text-emerald-800">Onboarding criado</p>
        <p className="mt-2 text-sm text-slate-700">O cliente e o contrato foram registados em estado pendente de assinatura.</p>
        <p className="mt-1 text-sm text-slate-700">Contrato: <strong>{created.contractNumber}</strong></p>
        <a href={`/clients/${created.clientId}`} className="mt-4 inline-flex rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white">
          Abrir cliente
        </a>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="space-y-6 rounded-xl border border-slate-200 bg-white p-6">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Nome legal" name="legalName" required maxLength={200} />
        <Field label="Nome de apresentação" name="displayName" required maxLength={120} />
        <Field label="Identificador (slug)" name="slug" required maxLength={120} placeholder="empresa-exemplo" />
        <Field label="Número do contrato" name="contractNumber" required maxLength={100} />
        <Field label="País (ISO 2 letras)" name="countryCode" defaultValue="AO" required maxLength={2} />
        <Field label="Fuso horário" name="timezone" defaultValue="Africa/Luanda" required maxLength={100} />
        <Field label="Início previsto" name="startsAt" type="date" />
        <Field label="Fim previsto" name="endsAt" type="date" />
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold text-slate-900">Serviços a incluir no contrato</legend>
        <p className="text-xs text-slate-500">A inclusão no contrato não activa automaticamente o serviço. A disponibilidade operacional é controlada separadamente.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {services.map((service) => (
            <label key={service.service_key} className="flex items-start gap-3 rounded-lg border border-slate-200 p-3">
              <input
                type="checkbox"
                checked={serviceKeys.includes(service.service_key)}
                onChange={(event) => toggleService(service.service_key, event.target.checked)}
                className="mt-0.5"
              />
              <span>
                <span className="block text-sm font-medium text-slate-900">{service.display_name}</span>
                <span className="mt-1 block text-xs text-slate-500">Disponibilidade: {service.availability}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button
        type="submit"
        disabled={saving || serviceKeys.length === 0 || services.length === 0}
        className="rounded-md bg-slate-950 px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50"
      >
        {saving ? 'A criar…' : 'Criar cliente e contrato pendente'}
      </button>
    </form>
  )
}

function Field({
  label, name, type = 'text', defaultValue, required = false, maxLength, placeholder,
}: {
  label: string
  name: string
  type?: string
  defaultValue?: string
  required?: boolean
  maxLength?: number
  placeholder?: string
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-800">{label}</span>
      <input
        name={name}
        type={type}
        defaultValue={defaultValue}
        required={required}
        maxLength={maxLength}
        placeholder={placeholder}
        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
      />
    </label>
  )
}
