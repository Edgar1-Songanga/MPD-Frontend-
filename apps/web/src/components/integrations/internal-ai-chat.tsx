'use client'

import { useState } from 'react'
import type { FormEvent } from 'react'

type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
}

export function InternalAiChat({ clientId }: { clientId: string }) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [conversationId, setConversationId] = useState<string | undefined>()
  const [prompt, setPrompt] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = prompt.trim()
    if (!value || sending) return

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: value,
    }
    setMessages((current) => [...current, userMessage])
    setPrompt('')
    setSending(true)
    setError('')

    try {
      const response = await fetch('/api/internal/ai/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          clientId,
          prompt: value,
          ...(conversationId ? { conversationId } : {}),
        }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) {
        setError(result?.error ?? 'O assistente não conseguiu responder.')
        return
      }
      if (typeof result?.text !== 'string' || !result.text.trim()) {
        setError('O serviço devolveu uma resposta inválida.')
        return
      }
      if (typeof result.conversationId === 'string') setConversationId(result.conversationId)
      setMessages((current) => [...current, {
        id: result.requestId ?? `assistant-${Date.now()}`,
        role: 'assistant',
        content: result.text,
      }])
    } catch {
      setError('Não foi possível contactar o serviço de IA.')
    } finally {
      setSending(false)
    }
  }

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold text-slate-950">Assistente interno</h2>
        <p className="mt-1 text-xs text-slate-500">Esta interface não concede permissões de escrita na plataforma. As respostas são apoio informativo e não substituem aprovação ou validação operacional.</p>
      </div>

      <div className="min-h-[280px] space-y-3 rounded-xl border border-slate-200 bg-white p-5" role="log" aria-live="polite" aria-label="Conversa com o assistente">
        {messages.length === 0 ? (
          <p className="text-sm text-slate-500">Escreve uma pergunta para iniciar a conversa.</p>
        ) : messages.map((message) => (
          <article key={message.id} className={message.role === 'user' ? 'ml-auto max-w-[85%] rounded-xl bg-slate-100 p-3' : 'mr-auto max-w-[90%] rounded-xl border border-slate-200 p-3'}>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              {message.role === 'user' ? 'Utilizador' : 'Assistente'}
            </p>
            <p className="whitespace-pre-wrap text-sm leading-6 text-slate-800">{message.content}</p>
          </article>
        ))}
        {sending && <p className="text-xs text-slate-500">A preparar resposta…</p>}
      </div>

      <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="block text-xs font-medium text-slate-600" htmlFor="internal-ai-prompt">Mensagem</label>
        <textarea
          id="internal-ai-prompt"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          maxLength={12000}
          rows={4}
          placeholder="Escreve a tua pergunta…"
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
        />
        {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-slate-400">{prompt.length}/12000</span>
          <button type="submit" disabled={sending || !prompt.trim()} className="rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
            {sending ? 'A enviar…' : 'Enviar mensagem'}
          </button>
        </div>
      </form>
    </section>
  )
}
