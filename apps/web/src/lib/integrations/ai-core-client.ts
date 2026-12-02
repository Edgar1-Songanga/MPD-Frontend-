import 'server-only'

import { createHmac } from 'node:crypto'

export interface AiCoreChatInput {
  tenantId: string
  userId: string
  correlationId: string
  roles: readonly string[]
  prompt: string
  conversationId?: string
}

export interface AiCoreChatResult {
  requestId: string
  provider: string
  text: string
}

function base64UrlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url')
}

export async function generateWithAiCore(input: AiCoreChatInput): Promise<AiCoreChatResult> {
  const baseUrl = process.env.AI_CORE_BASE_URL?.trim()
  const apiKey = process.env.AI_CORE_API_KEY?.trim()
  const signingSecret = process.env.AI_CONTEXT_SIGNING_SECRET
  const bypass = process.env.AI_CORE_VERCEL_BYPASS?.trim()
  const space = process.env.AI_CORE_SPACE?.trim()
  const issuer = process.env.AI_CONTEXT_ISSUER?.trim()
  const audience = process.env.AI_CONTEXT_AUDIENCE?.trim()

  if (
    !baseUrl || !apiKey || !signingSecret || !space || !issuer || !audience ||
    apiKey.length < 32 || signingSecret.length < 32 ||
    !/^[a-z][a-z0-9-]{1,63}$/.test(space) ||
    !/^[a-z][a-z0-9-]{1,63}$/.test(issuer)
  ) {
    throw new Error('AI_CORE_NOT_CONFIGURED')
  }
  if (!input.tenantId || !input.userId || !input.prompt.trim() || input.prompt.length > 12000) {
    throw new Error('AI_CORE_INVALID_INPUT')
  }

  let endpoint: URL
  try {
    endpoint = new URL('/api/v1/ai/generate', baseUrl)
  } catch {
    throw new Error('AI_CORE_INVALID_BASE_URL')
  }
  if (
    endpoint.username || endpoint.password ||
    !['https:', 'http:'].includes(endpoint.protocol)
  ) throw new Error('AI_CORE_INVALID_BASE_URL')
  if (process.env.NODE_ENV === 'production' && endpoint.protocol !== 'https:') {
    throw new Error('AI_CORE_HTTPS_REQUIRED')
  }

  const now = Math.floor(Date.now() / 1000)
  const payload = base64UrlJson({
    space,
    tenantId: input.tenantId,
    userId: input.userId,
    roles: [...input.roles],
    iat: now,
    exp: now + 240,
    iss: issuer,
    aud: audience,
    accessLevel: 'STANDARD',
  })
  const signature = createHmac('sha256', signingSecret).update(payload).digest('base64url')
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 30000)

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        'x-ai-core-key': apiKey,
        'x-ai-context-token': payload + '.' + signature,
        'x-correlation-id': input.correlationId,
        ...(bypass ? { 'x-vercel-protection-bypass': bypass } : {}),
      },
      body: JSON.stringify({
        space,
        operation: 'CHAT',
        input: input.prompt.trim(),
        ...(input.conversationId ? { conversationId: input.conversationId } : {}),
        userId: input.userId,
        tenantId: input.tenantId,
        roles: [...input.roles],
      }),
    })

    const contentLength = Number(response.headers.get('content-length') ?? '0')
    if (Number.isFinite(contentLength) && contentLength > 500000) throw new Error('AI_CORE_RESPONSE_TOO_LARGE')
    const raw = await response.text()
    if (Buffer.byteLength(raw, 'utf8') > 500000) throw new Error('AI_CORE_RESPONSE_TOO_LARGE')
    if (!response.ok) throw new Error('AI_CORE_UPSTREAM_REJECTED')

    let result: unknown
    try {
      result = JSON.parse(raw)
    } catch {
      throw new Error('AI_CORE_INVALID_RESPONSE')
    }
    if (
      typeof result !== 'object' || result === null || Array.isArray(result) ||
      typeof (result as Record<string, unknown>).text !== 'string' ||
      !(result as Record<string, unknown>).text ||
      (result as Record<string, unknown>).text.length > 200000 ||
      typeof (result as Record<string, unknown>).requestId !== 'string' ||
      !(result as Record<string, unknown>).requestId ||
      (result as Record<string, unknown>).requestId.length > 128 ||
      ((result as Record<string, unknown>).provider !== undefined && typeof (result as Record<string, unknown>).provider !== 'string') ||
      ((result as Record<string, unknown>).model !== undefined && typeof (result as Record<string, unknown>).model !== 'string')
    ) throw new Error('AI_CORE_INVALID_RESPONSE')

    const value = result as { requestId: string; provider?: string; model?: string; text: string }
    return {
      requestId: value.requestId,
      provider: [value.provider, value.model].filter(Boolean).join('/') || 'AI Core',
      text: value.text,
    }
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('AI_CORE_')) throw error
    if (error instanceof Error && error.name === 'AbortError') throw new Error('AI_CORE_TIMEOUT')
    throw new Error('AI_CORE_UPSTREAM_UNAVAILABLE')
  } finally {
    clearTimeout(timeout)
  }
}
