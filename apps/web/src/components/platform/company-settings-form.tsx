'use client'

import { FormEvent, useEffect, useState } from 'react'

interface CompanySettings {
  legal_name: string
  display_name: string
  legal_form: string | null
  jurisdiction: string
  base_currency: string
  timezone: string
  website_url: string | null
  company_status: string
  updated_at: string
}

interface Props {
  canEdit: boolean
}

export function CompanySettingsForm({ canEdit }: Props) {
  const [company, setCompany] = useState<CompanySettings | null>(null)
  const [form, setForm] = useState({
    legalName: '',
    displayName: '',
    legalForm: '',
    jurisdiction: 'AO',
    baseCurrency: 'AOA',
    timezone: 'Africa/Luanda',
    websiteUrl: '',
  })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function load() {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/platform/company', { cache: 'no-store' })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error ?? 'Não foi possível carregar a configuração.')

      const record: CompanySettings = payload.company
      setCompany(record)
      setForm({
        legalName: record.legal_name,
        displayName: record.display_name,
        legalForm: record.legal_form ?? '',
        jurisdiction: record.jurisdiction,
        baseCurrency: record.base_currency,
        timezone: record.timezone,
        websiteUrl: record.website_url ?? '',
      })
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Erro ao carregar os dados.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  function updateField(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')

    try {
      const response = await fetch('/api/platform/company', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error ?? 'A actualização foi recusada.')

      setNotice('A configuração foi actualizada e registada na auditoria.')
      await load()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Erro ao guardar a configuração.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <p className="text-sm text-slate-500">A carregar dados institucionais…</p>

  if (!company) {
    return <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">{error || 'Dados indisponíveis.'}</p>
  }

  const fields: { key: keyof typeof form; label: string; maxLength?: number }[] = [
    { key: 'legalName', label: 'Denominação legal', maxLength: 200 },
    { key: 'displayName', label: 'Nome de apresentação', maxLength: 120 },
    { key: 'legalForm', label: 'Forma jurídica', maxLength: 120 },
    { key: 'jurisdiction', label: 'Jurisdição', maxLength: 2 },
    { key: 'baseCurrency', label: 'Moeda base', maxLength: 3 },
    { key: 'timezone', label: 'Fuso horário', maxLength: 100 },
    { key: 'websiteUrl', label: 'Website institucional', maxLength: 500 },
  ]

  return (
    <form onSubmit={save} className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="font-semibold text-slate-900">Dados da entidade</h2>
            <p className="mt-1 text-sm text-slate-500">
              As alterações exigem permissão institucional e são registadas na auditoria.
            </p>
          </div>
          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
            {company.company_status === 'active' ? 'Activo' : company.company_status}
          </span>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {fields.map((field) => (
            <label key={field.key} className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">{field.label}</span>
              <input
                value={form[field.key]}
                maxLength={field.maxLength}
                disabled={!canEdit || saving}
                onChange={(event) => updateField(field.key, event.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
              />
            </label>
          ))}
        </div>

        <p className="mt-5 text-xs text-slate-500">
          Última actualização: {new Date(company.updated_at).toLocaleString('pt-PT')}
        </p>
      </section>

      {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-md bg-green-50 p-3 text-sm text-green-800">{notice}</p>}

      {canEdit && (
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-slate-950 px-5 py-2.5 text-sm font-medium text-white disabled:opacity-60"
          >
            {saving ? 'A guardar…' : 'Guardar configuração'}
          </button>
        </div>
      )}
    </form>
  )
}
