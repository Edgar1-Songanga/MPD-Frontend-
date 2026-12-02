import Link from 'next/link'

export default function UnauthorizedPage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-12">
      <section className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-8">
        <h1 className="text-2xl font-semibold text-slate-950">Acesso não autorizado</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          A tua conta não tem permissões activas para aceder a esta área.
          Contacta o responsável pela administração da plataforma.
        </p>
        <Link href="/login" className="mt-6 inline-block text-sm font-medium underline">
          Voltar à autenticação
        </Link>
      </section>
    </main>
  )
}
