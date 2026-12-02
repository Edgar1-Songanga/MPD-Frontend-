import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  robots: { index: false, follow: false, noarchive: true },
}

export default function ClientUnavailablePage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-12">
      <section className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-8">
        <h1 className="text-2xl font-semibold text-slate-950">Área do cliente indisponível</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          A autenticação foi reconhecida, mas a área reservada ainda não está
          activada para esta organização. Nenhum dado operacional foi alterado.
        </p>
        <Link href="/login" className="mt-6 inline-block text-sm font-medium underline">
          Voltar à autenticação
        </Link>
      </section>
    </main>
  )
}
