import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { requireClientOperatorAccess, ClientOperatorAuthorizationError, assertClientOperationEnabled, ClientOperationUnavailableError } from '@/lib/client/operators'
import { assertSameOrigin } from '@/lib/platform/csrf'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const dateTimePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

function isValidIsoDateTime(value: unknown): value is string {
  if (typeof value !== 'string' || !dateTimePattern.test(value)) return false
  const parsed = new Date(value)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString() === value
}

function errorResponse(error: unknown) {
  if (error instanceof ClientOperatorAuthorizationError) return NextResponse.json({ error: error.message }, { status: error.status })
  if (error instanceof ClientOperationUnavailableError) return NextResponse.json({ error: error.message }, { status: 503 })
  return NextResponse.json({ error: 'Academy operation is unavailable' }, { status: 503 })
}

export async function GET(request: NextRequest) {
  try {
    const clientId = request.nextUrl.searchParams.get('clientId')
    if (!clientId || !uuidPattern.test(clientId)) return NextResponse.json({ error: 'A valid clientId is required' }, { status: 400 })
    await requireClientOperatorAccess(clientId, 'read')
    await assertClientOperationEnabled('academy', 'read')
    const supabase = await createClient() as unknown as SupabaseClient<any>
    const { data, error } = await supabase
      .from('client_training_programs')
      .select('id, client_id, program_code, title, description, delivery_mode, status, starts_at, ends_at, capacity, published_by, published_at, created_at')
      .eq('client_id', clientId)
      .order('created_at', { ascending: false })
      .limit(200)
    if (error) return NextResponse.json({ error: 'Unable to load training programmes' }, { status: 503 })
    return NextResponse.json({ programs: data ?? [] })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request)
    const body: unknown = await request.json()
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return NextResponse.json({ error: 'Invalid programme payload' }, { status: 400 })
    const input = body as Record<string, unknown>
    const clientId = input.clientId
    const programCode = input.programCode
    const title = input.title
    const description = input.description ?? ''
    const deliveryMode = input.deliveryMode
    const startsAt = input.startsAt || null
    const endsAt = input.endsAt || null
    const capacity = input.capacity === '' || input.capacity === null || input.capacity === undefined ? null : input.capacity

    if (
      typeof clientId !== 'string' || !uuidPattern.test(clientId) ||
      typeof programCode !== 'string' || programCode.trim().length < 2 || programCode.length > 80 ||
      typeof title !== 'string' || title.trim().length < 2 || title.length > 180 ||
      typeof description !== 'string' || description.length > 5000 ||
      !['online','in_person','hybrid'].includes(String(deliveryMode)) ||
      (startsAt !== null && !isValidIsoDateTime(startsAt)) ||
      (endsAt !== null && !isValidIsoDateTime(endsAt)) ||
      (startsAt && endsAt && Date.parse(String(endsAt)) < Date.parse(String(startsAt))) ||
      (capacity !== null && (!Number.isInteger(capacity) || Number(capacity) < 1 || Number(capacity) > 100000))
    ) return NextResponse.json({ error: 'Training programme fields are invalid' }, { status: 400 })

    const operator = await requireClientOperatorAccess(clientId, 'operate')
    await assertClientOperationEnabled('academy', 'write')
    const supabase = await createClient() as unknown as SupabaseClient<any>
    const { data, error } = await supabase
      .from('client_training_programs')
      .insert({
        client_id: clientId,
        program_code: programCode.trim(),
        title: title.trim(),
        description: description.trim(),
        delivery_mode: deliveryMode,
        status: 'draft',
        starts_at: startsAt,
        ends_at: endsAt,
        capacity,
        created_by: operator.user.id,
        updated_by: operator.user.id,
      })
      .select('id, client_id, program_code, title, status, delivery_mode, capacity, created_at')
      .single()

    if (error?.code === '23505') return NextResponse.json({ error: 'Programme code already exists for this client' }, { status: 409 })
    if (error) return NextResponse.json({ error: 'Training programme could not be created' }, { status: 422 })
    return NextResponse.json({ program: data }, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
