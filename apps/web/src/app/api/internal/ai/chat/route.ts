import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'node:crypto'
import { requirePlatformPermission, PlatformAuthorizationError } from '@/lib/platform/auth'
import {
  requireClientOperatorAccess,
  ClientOperatorAuthorizationError,
  assertClientOperationEnabled,
  ClientOperationUnavailableError,
} from '@/lib/client/operators'
import { assertSameOrigin } from '@/lib/platform/csrf'
import { generateWithAiCore } from '@/lib/integrations/ai-core-client'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request)
    const context = await requirePlatformPermission('ai.use')
    const body: unknown = await request.json()
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid AI request' }, { status: 400 })
    }

    const input = body as Record<string, unknown>
    if (
      typeof input.clientId !== 'string' || !uuidPattern.test(input.clientId) ||
      typeof input.prompt !== 'string' || !input.prompt.trim() || input.prompt.length > 12000 ||
      (input.conversationId !== undefined &&
        (typeof input.conversationId !== 'string' || !uuidPattern.test(input.conversationId)))
    ) {
      return NextResponse.json({ error: 'Client and prompt fields are invalid' }, { status: 400 })
    }

    const operator = await requireClientOperatorAccess(input.clientId, 'read')
    await assertClientOperationEnabled('ai_assistant', 'write')

    const correlationId = randomUUID()
    const conversationId = typeof input.conversationId === 'string' ? input.conversationId : randomUUID()
    const result = await generateWithAiCore({
      tenantId: input.clientId,
      userId: context.user.id,
      correlationId,
      roles: [context.role, operator.accessLevel],
      prompt: input.prompt,
      conversationId,
    })

    return NextResponse.json({ ...result, correlationId, conversationId })
  } catch (error) {
    if (error instanceof PlatformAuthorizationError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    if (error instanceof ClientOperatorAuthorizationError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    if (error instanceof ClientOperationUnavailableError) {
      return NextResponse.json({ error: error.message }, { status: 503 })
    }
    const code = error instanceof Error ? error.message : 'AI_CORE_UPSTREAM_UNAVAILABLE'
    const status = code === 'AI_CORE_INVALID_INPUT' ? 400 : 503
    return NextResponse.json(
      { error: status === 400 ? 'AI request is invalid' : 'Internal AI service is not configured or is temporarily unavailable' },
      { status }
    )
  }
}
