'use client'

import { useState } from 'react'

type NotificationItem = {
  id: string
  title: string
  body: string
  notification_type: string
  resource_type: string
  resource_id: string
  read_at: string | null
  created_at: string
}

export function NotificationFeed({ notifications }: { notifications: NotificationItem[] }) {
  const [items, setItems] = useState(notifications)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [error, setError] = useState('')

  async function markRead(id: string) {
    if (pendingId) return
    setPendingId(id)
    setError('')
    try {
      const response = await fetch(`/api/notifications/${id}/read`, { method: 'PATCH' })
      if (!response.ok) {
        setError('Não foi possível actualizar o aviso.')
        return
      }
      const result = await response.json()
      setItems((current) => current.map((item) =>
        item.id === id ? { ...item, read_at: result.notification.read_at } : item
      ))
    } catch {
      setError('Não foi possível contactar o serviço de notificações.')
    } finally {
      setPendingId(null)
    }
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-950">Notificações</h2>
        <span className="text-xs text-slate-500">{items.filter((item) => !item.read_at).length} por ler</span>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {items.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">Não existem notificações novas.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className={item.read_at ? 'text-sm font-medium text-slate-700' : 'text-sm font-semibold text-slate-950'}>
                    {item.title}
                  </p>
                  <p className="mt-1 text-sm text-slate-600">{item.body}</p>
                  <p className="mt-2 text-xs text-slate-400">
                    {new Date(item.created_at).toLocaleString('pt-AO', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                      timeZone: 'Africa/Luanda',
                    })}
                  </p>
                </div>
                {!item.read_at && (
                  <button
                    type="button"
                    disabled={pendingId === item.id}
                    onClick={() => markRead(item.id)}
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-50"
                  >
                    {pendingId === item.id ? 'A guardar…' : 'Marcar como lida'}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </section>
  )
}
