'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'

type ConfigurableRole = 'admin' | 'support' | 'auditor'

interface Permission {
  permission_key: string
  resource: string
  action: string
  description: string
  is_sensitive: boolean
}

interface Props {
  canManage: boolean
}

const roles: ConfigurableRole[] = ['admin', 'support', 'auditor']

export function RolePermissionManager({ canManage }: Props) {
  const [permissions, setPermissions] = useState<Permission[]>([])
  const [assignments, setAssignments] = useState<Record<ConfigurableRole, string[]>>({
    admin: [],
    support: [],
    auditor: [],
  })
  const [selectedRole, setSelectedRole] = useState<ConfigurableRole>('admin')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/platform/permissions', { cache: 'no-store' })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error ?? 'Não foi possível carregar as permissões.')

      const nextAssignments: Record<ConfigurableRole, string[]> = {
        admin: [],
        support: [],
        auditor: [],
      }

      for (const item of payload.roleAssignments ?? []) {
        if (roles.includes(item.role)) nextAssignments[item.role as ConfigurableRole].push(item.permission_key)
      }

      setPermissions(payload.permissions ?? [])
      setAssignments(nextAssignments)
      setSelected(new Set(nextAssignments[selectedRole]))
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Erro ao carregar permissões.')
    } finally {
      setLoading(false)
    }
  }, [selectedRole])

  useEffect(() => {
    void load()
  }, [load])

  function changeRole(role: ConfigurableRole) {
    setSelectedRole(role)
    setSelected(new Set(assignments[role]))
    setNotice('')
  }

  function togglePermission(key: string, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current)
      if (checked) next.add(key)
      else next.delete(key)
      return next
    })
  }

  async function save() {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const permissionKeys = Array.from(selected)
      const response = await fetch('/api/platform/permissions', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: selectedRole, permissionKeys }),
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error ?? 'A alteração das permissões foi recusada.')

      setAssignments((current) => ({ ...current, [selectedRole]: permissionKeys }))
      setNotice(`As permissões da função ${selectedRole} foram actualizadas e registadas na auditoria.`)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Erro ao guardar permissões.')
    } finally {
      setSaving(false)
    }
  }

  const grouped = useMemo(() => {
    return permissions.reduce<Record<string, Permission[]>>((groups, permission) => {
      groups[permission.resource] ??= []
      groups[permission.resource].push(permission)
      return groups
    }, {})
  }, [permissions])

  if (loading) return <p className="text-sm text-slate-500">A carregar a matriz de permissões…</p>

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold text-slate-900">Função administrativa</h2>
            <p className="mt-1 text-sm text-slate-500">
              A função Owner mantém sempre todas as permissões e não pode ser alterada nesta matriz.
            </p>
          </div>
          <select
            value={selectedRole}
            onChange={(event) => changeRole(event.target.value as ConfigurableRole)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="admin">Administrador</option>
            <option value="support">Suporte</option>
            <option value="auditor">Auditor</option>
          </select>
        </div>
      </section>

      {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-md bg-green-50 p-3 text-sm text-green-800">{notice}</p>}

      {Object.entries(grouped).map(([resource, items]) => (
        <section key={resource} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <h3 className="border-b border-slate-200 bg-slate-50 px-5 py-3 text-sm font-semibold text-slate-800">
            {resource}
          </h3>
          <div className="divide-y divide-slate-100">
            {items.map((permission) => (
              <label key={permission.permission_key} className="flex items-start gap-3 px-5 py-3">
                <input
                  type="checkbox"
                  checked={selected.has(permission.permission_key)}
                  disabled={!canManage || saving || permission.permission_key === 'platform.dashboard.read'}
                  onChange={(event) => togglePermission(permission.permission_key, event.target.checked)}
                  className="mt-1"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-slate-800">
                    {permission.action}
                    {permission.is_sensitive && (
                      <span className="ml-2 text-xs font-medium text-amber-700">Sensível</span>
                    )}
                  </span>
                  <span className="mt-1 block text-xs text-slate-500">{permission.description}</span>
                  <span className="mt-1 block font-mono text-[11px] text-slate-400">{permission.permission_key}</span>
                </span>
              </label>
            ))}
          </div>
        </section>
      ))}

      {canManage && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="rounded-md bg-slate-950 px-5 py-2.5 text-sm font-medium text-white disabled:opacity-60"
          >
            {saving ? 'A guardar…' : 'Guardar permissões'}
          </button>
        </div>
      )}
    </div>
  )
}
