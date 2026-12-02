'use client'

import { FormEvent, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/browser'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')
    setError('')
    setLoading(true)

    try {
      const supabase = createClient()
      const appUrl = window.location.origin
      const { error: recoveryError } = await supabase.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        { redirectTo: `${appUrl}/auth/callback?next=/reset-password` }
      )

      if (recoveryError) {
        setError('Não foi possível solicitar a recuperação. Tenta novamente mais tarde.')
      } else {
        setMessage('Se a conta existir, receberás instruções no endereço indicado.')
      }
    } catch {
      setError('O serviço de autenticação não está disponível neste momento.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-12">
      <section className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold text-slate-950">Recuperar acesso</h1>
        <p className="mt-2 text-sm text-slate-600">
          Indica o e-mail associado à tua conta.
        </p>
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <label htmlFor="email" className="block text-sm font-medium text-slate-700">
            Endereço de e-mail
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2 outline-none focus:border-slate-700"
          />
          {message && <p role="status" className="text-sm text-green-700">{message}</p>}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-slate-950 px-4 py-2.5 font-medium text-white disabled:opacity-60"
          >
            {loading ? 'A enviar…' : 'Enviar instruções'}
          </button>
        </form>
        <p className="mt-5 text-center text-sm text-slate-600">
          <Link href="/login" className="underline underline-offset-4">Voltar ao início de sessão</Link>
        </p>
      </section>
    </main>
  )
}
