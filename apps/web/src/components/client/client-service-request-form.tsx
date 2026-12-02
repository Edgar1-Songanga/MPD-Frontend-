'use client'

import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'

type RequestableService = {
  id: string
  clientId: string
  clientName: string
  contractNumber: string
  serviceKey: string
  serviceName: string
}

export function ClientServiceRequestForm({ services }: { services: RequestableService[] }) {
  const [serviceId, setServiceId] = useState(services[0]?.id ?? '')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [idempotencyKey, setIdempotencyKey] = useState('')
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null)
  const selected = useMemo(() => services.find((service) => service.id === serviceId), [services, serviceId])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected || submitting) return

    setSubmitting(true)
    setFeedback(null)
    const requestKey = idempotencyKey || crypto.randomUUID()
    setIdempotencyKey(requestKey)
    try {
      const response = await fetch('/api/client/requests', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          clientId: selected.clientId,
          contractServiceId: selected.id,
          requestType: `${selected.serviceKey}.request`,
          idempotencyKey: requestKey,
          title: title.trim(),
          description: description.trim(),
        }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) {
        setFeedback({
          kind: 'error',
          message: response.status === 409
            ? 'Este pedido já foi submetido.'
            : result?.error ?? 'Não foi possível submeter o pedido.',
        })
        return
      }

      setTitle('')
      setDescription('')
      setIdempotencyKey('')
      setFeedback({ kind: 'success', message: 'Pedido submetido. Poderás acompanhar o estado nesta área.' })
      window.location.reload()
    } catch {
      setFeedback({ kind: 'error', message: 'Não foi possível contactar o serviço. Tenta novamente.' })
    } finally {
      setSubmitting(false)
    }
  }

  if (services.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <p className="text-sm text-slate-600">Ainda não existem serviços activos e disponíveis para pedidos neste contrato.</p>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
      <div>
        <label htmlFor="contract-service" className="mb-1 block text-sm font-medium text-slate-800">Serviço contratado</label>
        <select
          id="contract-service"
          value={serviceId}
          onChange={(event) => setServiceId(event.target.value)}
          required
          className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        >
          {services.map((service) => (
            <option key={service.id} value={service.id}>
              {service.clientName} · {service.serviceName} · {service.contractNumber}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="request-title" className="mb-1 block text-sm font-medium text-slate-800">Assunto</label>
        <input
          id="request-title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          minLength={3}
          maxLength={180}
          required
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
          placeholder="Descreve brevemente o que precisas"
        />
      </div>
      <div>
        <label htmlFor="request-description" className="mb-1 block text-sm font-medium text-slate-800">Detalhes</label>
        <textarea
          id="request-description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={10000}
          rows={4}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
          placeholder="Inclui o contexto necessário, evitando palavras-passe ou credenciais."
        />
      </div>
      {feedback && (
        <p role="status" aria-live="polite" className={feedback.kind === 'success' ? 'text-sm text-emerald-700' : 'text-sm text-red-700'}>
          {feedback.message}
        </p>
      )}
      <button
        type="submit"
        disabled={!selected || submitting || title.trim().length < 3}
        className="rounded-md bg-slate-950 px-4 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        {submitting ? 'A submeter…' : 'Submeter pedido'}
      </button>
    </form>
  )
}
