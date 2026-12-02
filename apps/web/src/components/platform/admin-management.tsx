'use client'

import { FormEvent, useCallback, useEffect, useState } from 'react'

type AdminRole = 'owner' | 'admin' | 'support' | 'auditor'
type AdminStatus = 'active' | 'suspended'

interface PlatformAdministrator {
  userId: string
  email: string | null
  emailConfirmed: boolean
  lastSignInAt: string | null
  role: AdminRole
  status: AdminStatus
  createdAt: string
  updatedAt: string
}

interface Props {
  canCreate: boolean
  canUpdate: boolean
  canDelete: boolean
}

export function AdminManagement({ canCreate, canUpdate, canDelete }: Props) {
  const [administrators, setAdministrators] = useState<PlatformAdministrator[]>([])
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<AdminRole>('admin')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadAdministrators = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const response = await fetch('/api/platform/admins', { cache: 'no-store' })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error ?? 'Não foi possível carregar os administradores.')
      setAdministrators(payload.administrators ?? [])
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Erro ao carregar os dados.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadAdministrators()
  }, [loadAdministrators])

  async function inviteAdministrator(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')

    try {
      const response = await fetch('/api/platform/admins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, role }),
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error ?? 'Não foi possível criar o convite.')

      setEmail('')
      setNotice('O convite foi processado. O novo administrador deverá concluir a activação pelo e-mail.')
      await loadAdministrators()
    } catch (inviteError) {
      setError(inviteError instanceof Error ? inviteError.message : 'Erro ao criar o convite.')
    } finally {
      setSaving(false)
    }
  }

  async function updateAdministrator(admin: PlatformAdministrator, nextRole: AdminRole, nextStatus: AdminStatus) {
    setSaving(true)
    setError('')
    setNotice('')

    try {
      const response = await fetch(`/api/platform/admins/${admin.userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: nextRole, status: nextStatus }),
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error ?? 'A alteração foi recusada.')
      setNotice('As permissões do administrador foram actualizadas.')
      await loadAdministrators()
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Erro ao actualizar o administrador.')
    } finally {
      setSaving(false)
    }
  }

  async function removeAdministrator(admin: PlatformAdministrator) {
    if (!window.confirm(`Revogar o acesso administrativo de ${admin.email ?? admin.userId}?`)) return

    setSaving(true)
    setError('')
    setNotice('')

    try {
      const response = await fetch(`/api/platform/admins/${admin.userId}`, { method: 'DELETE' })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error ?? 'A revogação foi recusada.')
      setNotice('O acesso administrativo foi revogado. A conta de autenticação não foi apagada.')
      await loadAdministrators()
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : 'Erro ao revogar o acesso.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      {canCreate && (
        <form onSubmit={inviteAdministrator} className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">Convidar administrador</h2>
          <div className="mt-4 grid gap-3 md:grid-cols-[1fr_200px_auto]">
            <label className="block">
              <span className="mb-1 block text-sm text-slate-600">E-mail</span>
              <input
                type="email"
                required
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2"
                placeholder="nome@empresa.com"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm text-slate-600">Função inicial</span>
              <select
                value={role}
                onChange={(event) => setRole(event.target.value as AdminRole)}
                className="w-full rounded-md border border-slate-300 px-3 py-2"
              >
                <option value="admin">Administrador</option>
                <option value="support">Suporte</option>
                <option value="auditor">Auditor</option>
                <option value="owner">Super Admin / Owner</option>
              </select>
            </label>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                {saving ? 'A processar…' : 'Enviar convite'}
              </button>
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            A atribuição de Owner concede controlo total. Usa essa função apenas quando for necessário.
          </p>
        </form>
      )}

      {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-md bg-green-50 p-3 text-sm text-green-800">{notice}</p>}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="font-semibold text-slate-900">Administradores registados</h2>
            <p className="mt-1 text-xs text-slate-500">{administrators.length} contas administrativas</p>
          </div>
          <button
            type="button"
            onClick={() => void loadAdministrators()}
            disabled={loading || saving}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 disabled:opacity-60"
          >
            Actualizar
          </button>
        </div>

        {loading ? (
          <p className="p-5 text-sm text-slate-500">A carregar os registos…</p>
        ) : administrators.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">Não existem administradores para apresentar.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Conta</th>
                  <th className="px-5 py-3 font-medium">Função</th>
                  <th className="px-5 py-3 font-medium">Estado</th>
                  <th className="px-5 py-3 font-medium">Último acesso</th>
                  {(canUpdate || canDelete) && <th className="px-5 py-3 font-medium">Controlo</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {administrators.map((admin) => (
                  <tr key={admin.userId}>
                    <td className="px-5 py-4">
                      <p className="font-medium text-slate-900">{admin.email ?? 'E-mail indisponível'}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        {admin.emailConfirmed ? 'E-mail confirmado' : 'Convite por concluir'}
                      </p>
                    </td>
                    <td className="px-5 py-4 text-slate-700">{admin.role === 'owner' ? 'Super Admin' : admin.role === 'admin' ? 'Administrador' : admin.role === 'support' ? 'Suporte' : 'Auditor'}</td>
                    <td className="px-5 py-4">
                      <span className={admin.status === 'active'
                        ? 'rounded-full bg-emerald-50 px-2.5 py-1 text-xs text-emerald-700'
                        : 'rounded-full bg-amber-50 px-2.5 py-1 text-xs text-amber-700'}>
                        {admin.status === 'active' ? 'Activo' : 'Suspenso'}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      {admin.lastSignInAt ? new Date(admin.lastSignInAt).toLocaleString('pt-PT') : 'Sem registo'}
                    </td>
                    {(canUpdate || canDelete) && (
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap gap-2">
                          {canUpdate && (
                            <>
                              <select
                                aria-label={`Função de ${admin.email ?? admin.userId}`}
                                value={admin.role}
                                disabled={saving}
                                onChange={(event) => void updateAdministrator(admin, event.target.value as AdminRole, admin.status)}
                                className="rounded-md border border-slate-300 px-2 py-1.5 text-xs"
                              >
                                <option value="owner">Super Admin</option>
                                <option value="admin">Admin</option>
                                <option value="support">Suporte</option>
                                <option value="auditor">Auditor</option>
                              </select>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void updateAdministrator(admin, admin.role, admin.status === 'active' ? 'suspended' : 'active')}
                                className="rounded-md border border-slate-300 px-2 py-1.5 text-xs text-slate-700 disabled:opacity-60"
                              >
                                {admin.status === 'active' ? 'Suspender' : 'Reactivar'}
                              </button>
                            </>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void removeAdministrator(admin)}
                              className="rounded-md border border-red-200 px-2 py-1.5 text-xs text-red-700 disabled:opacity-60"
                            >
                              Revogar
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
