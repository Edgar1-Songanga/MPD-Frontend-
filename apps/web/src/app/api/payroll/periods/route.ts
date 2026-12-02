import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import {
  requireClientOperatorAccess,
  ClientOperatorAuthorizationError,
  assertClientOperationEnabled,
  ClientOperationUnavailableError,
} from '@/lib/client/operators'
import { assertSameOrigin } from '@/lib/platform/csrf'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const datePattern = /^\d{4}-\d{2}-\d{2}$/

function validDate(value: string) {
  return datePattern.test(value) &&
    !Number.isNaN(Date.parse(value + 'T00:00:00.000Z')) &&
    new Date(value + 'T00:00:00.000Z').toISOString().slice(0, 10) === value
}

function errorResponse(error: unknown) {
  if (error instanceof ClientOperatorAuthorizationError) {
    return NextResponse.json({ error: error.message }, { status: error.status })
  }
  if (error instanceof ClientOperationUnavailableError) {
    return NextResponse.json({ error: error.message }, { status: 503 })
  }
  return NextResponse.json({ error: 'Payroll operation is unavailable' }, { status: 503 })
}

export async function GET(request: NextRequest) {
  try {
    const clientId = request.nextUrl.searchParams.get('clientId')
    if (!clientId || !uuidPattern.test(clientId)) {
      return NextResponse.json({ error: 'A valid clientId is required' }, { status: 400 })
    }

    await requireClientOperatorAccess(clientId, 'read')
    await assertClientOperationEnabled('payroll', 'read')

    const supabase = await createClient() as unknown as SupabaseClient<any>
    const { data, error } = await supabase
      .from('client_payroll_periods')
      .select('id, client_id, period_code, starts_on, ends_on, currency_code, status, created_by, approved_by, approved_at, created_at, updated_at')
      .eq('client_id', clientId)
      .order('starts_on', { ascending: false })
      .limit(100)

    if (error) return NextResponse.json({ error: 'Unable to load payroll periods' }, { status: 503 })
    return NextResponse.json({ periods: data ?? [] })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request)
    const body: unknown = await request.json()
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid payroll period payload' }, { status: 400 })
    }

    const input = body as Record<string, unknown>
    const clientId = input.clientId
    const periodCode = input.periodCode
    const startsOn = input.startsOn
    const endsOn = input.endsOn
    const currencyCode = typeof input.currencyCode === 'string' ? input.currencyCode.trim().toUpperCase() : ''

    if (
      typeof clientId !== 'string' || !uuidPattern.test(clientId) ||
      typeof periodCode !== 'string' || periodCode.trim().length < 2 || periodCode.length > 40 ||
      typeof startsOn !== 'string' || !validDate(startsOn) ||
      typeof endsOn !== 'string' || !validDate(endsOn) || endsOn < startsOn ||
      !/^[A-Z]{3}$/.test(currencyCode)
    ) {
      return NextResponse.json({ error: 'Payroll period fields are invalid' }, { status: 400 })
    }

    const operator = await requireClientOperatorAccess(clientId, 'operate')
    await assertClientOperationEnabled('payroll', 'write')

    const supabase = await createClient() as unknown as SupabaseClient<any>
    const { data, error } = await supabase
      .from('client_payroll_periods')
      .insert({
        client_id: clientId,
        period_code: periodCode.trim(),
        starts_on: startsOn,
        ends_on: endsOn,
        currency_code: currencyCode,
        created_by: operator.user.id,
        updated_by: operator.user.id,
      })
      .select('id, client_id, period_code, starts_on, ends_on, currency_code, status, created_at')
      .single()

    if (error?.code === '23505') {
      return NextResponse.json({ error: 'This payroll period code already exists for the client' }, { status: 409 })
    }
    if (error) return NextResponse.json({ error: 'Payroll period could not be created' }, { status: 422 })
    return NextResponse.json({ period: data }, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
