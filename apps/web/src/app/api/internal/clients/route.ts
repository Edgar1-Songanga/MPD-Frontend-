import { NextRequest, NextResponse } from 'next/server'
import { requirePlatformPermission } from '@/lib/platform/auth'
import { assertSameOrigin } from '@/lib/platform/csrf'
import { createServiceClient } from '@/lib/supabase/service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const datePattern = /^\d{4}-\d{2}-\d{2}$/
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request)
    const actor = await requirePlatformPermission('clients.manage')
    const body: unknown = await request.json().catch(() => null)

    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid client payload' }, { status: 400 })
    }

    const input = body as Record<string, unknown>
    const legalName = typeof input.legalName === 'string' ? input.legalName.trim() : ''
    const displayName = typeof input.displayName === 'string' ? input.displayName.trim() : ''
    const slug = typeof input.slug === 'string' ? input.slug.trim().toLowerCase() : ''
    const countryCode = typeof input.countryCode === 'string' ? input.countryCode.trim().toUpperCase() : ''
    const timezone = typeof input.timezone === 'string' ? input.timezone.trim() : ''
    const contractNumber = typeof input.contractNumber === 'string' ? input.contractNumber.trim() : ''
    const startsAt = input.startsAt === '' || input.startsAt === null ? null : input.startsAt
    const endsAt = input.endsAt === '' || input.endsAt === null ? null : input.endsAt
    const serviceKeys = input.serviceKeys

    if (
      legalName.length < 2 || legalName.length > 200 ||
      displayName.length < 2 || displayName.length > 120 ||
      !slugPattern.test(slug) ||
      !/^[A-Z]{2}$/.test(countryCode) ||
      timezone.length < 1 || timezone.length > 100 ||
      contractNumber.length < 2 || contractNumber.length > 100 ||
      (startsAt !== null && (typeof startsAt !== 'string' || !datePattern.test(startsAt))) ||
      (endsAt !== null && (typeof endsAt !== 'string' || !datePattern.test(endsAt))) ||
      !Array.isArray(serviceKeys) ||
      serviceKeys.length < 1 || serviceKeys.length > 7 ||
      !serviceKeys.every((key) => typeof key === 'string' && /^[a-z][a-z0-9_]{1,59}$/.test(key))
    ) {
      return NextResponse.json({ error: 'Client or contract fields are invalid' }, { status: 400 })
    }

    const service = createServiceClient() as any
    const correlationId = crypto.randomUUID()
    const { data, error } = await service.rpc('platform_client_create', {
      p_legal_name: legalName,
      p_display_name: displayName,
      p_slug: slug,
      p_country_code: countryCode,
      p_timezone: timezone,
      p_contract_number: contractNumber,
      p_starts_at: startsAt,
      p_ends_at: endsAt,
      p_service_keys: serviceKeys,
      p_actor_user_id: actor.user.id,
      p_correlation_id: correlationId,
    })

    if (error) {
      const conflict = error.code === '23505'
      return NextResponse.json(
        { error: conflict ? 'The client slug or contract number already exists' : 'Client onboarding could not be created' },
        { status: conflict ? 409 : 422 }
      )
    }

    return NextResponse.json({ onboarding: data, correlationId }, { status: 201 })
  } catch (error) {
    const status = error && typeof error === 'object' && 'status' in error
      ? Number((error as { status: unknown }).status)
      : 503
    return NextResponse.json(
      { error: status === 401 ? 'Authentication required' : status === 403 ? 'Client management permission required' : 'Unable to create client onboarding' },
      { status: status === 401 || status === 403 ? status : 503 }
    )
  }
}
