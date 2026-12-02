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

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

function errorResponse(error: unknown) {
  if (error instanceof ClientOperatorAuthorizationError) {
    return NextResponse.json({ error: error.message }, { status: error.status })
  }
  if (error instanceof ClientOperationUnavailableError) {
    return NextResponse.json({ error: error.message }, { status: 503 })
  }
  return NextResponse.json({ error: 'Payroll item operation is unavailable' }, { status: 503 })
}

export async function GET(request: NextRequest) {
  try {
    const clientId = request.nextUrl.searchParams.get('clientId')
    const periodId = request.nextUrl.searchParams.get('periodId')
    if (!clientId || !uuidPattern.test(clientId) || !periodId || !uuidPattern.test(periodId)) {
      return NextResponse.json({ error: 'Valid clientId and periodId are required' }, { status: 400 })
    }

    await requireClientOperatorAccess(clientId, 'read')
    await assertClientOperationEnabled('payroll', 'read')

    const supabase = await createClient() as unknown as SupabaseClient<any>
    const { data, error } = await supabase
      .from('client_payroll_items')
      .select('id, client_id, payroll_period_id, employee_id, item_code, item_type, amount_minor, currency_code, description, status, created_at')
      .eq('client_id', clientId)
      .eq('payroll_period_id', periodId)
      .order('item_code')

    if (error) return NextResponse.json({ error: 'Unable to load payroll items' }, { status: 503 })
    return NextResponse.json({ items: data ?? [] })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request)
    const body: unknown = await request.json()
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid payroll item payload' }, { status: 400 })
    }

    const input = body as Record<string, unknown>
    const clientId = input.clientId
    const periodId = input.periodId
    const employeeId = input.employeeId
    const itemCode = input.itemCode
    const itemType = input.itemType
    const amountMinor = input.amountMinor
    const description = input.description ?? ''

    if (
      typeof clientId !== 'string' || !uuidPattern.test(clientId) ||
      typeof periodId !== 'string' || !uuidPattern.test(periodId) ||
      typeof employeeId !== 'string' || !uuidPattern.test(employeeId) ||
      typeof itemCode !== 'string' || itemCode.trim().length < 2 || itemCode.length > 80 ||
      !['earning','deduction','employer_contribution'].includes(String(itemType)) ||
      typeof amountMinor !== 'string' || !/^(0|[1-9][0-9]{0,17})$/.test(amountMinor) ||
      typeof description !== 'string' || description.length > 500
    ) {
      return NextResponse.json({ error: 'Payroll item fields are invalid' }, { status: 400 })
    }

    const operator = await requireClientOperatorAccess(clientId, 'operate')
    await assertClientOperationEnabled('payroll', 'write')

    const supabase = await createClient() as unknown as SupabaseClient<any>
    const { data: period, error: periodError } = await supabase
      .from('client_payroll_periods')
      .select('id, currency_code, status')
      .eq('id', periodId)
      .eq('client_id', clientId)
      .maybeSingle()

    if (periodError) return NextResponse.json({ error: 'Unable to verify payroll period' }, { status: 503 })
    if (!period) return NextResponse.json({ error: 'Payroll period not found' }, { status: 404 })
    if (period.status !== 'draft') {
      return NextResponse.json({ error: 'Payroll items can only be changed while the period is in draft' }, { status: 409 })
    }

    const { data, error } = await supabase
      .from('client_payroll_items')
      .insert({
        client_id: clientId,
        payroll_period_id: periodId,
        employee_id: employeeId,
        item_code: itemCode.trim(),
        item_type: itemType,
        amount_minor: amountMinor,
        currency_code: period.currency_code,
        description: description.trim(),
        created_by: operator.user.id,
        updated_by: operator.user.id,
      })
      .select('id, client_id, payroll_period_id, employee_id, item_code, item_type, amount_minor, currency_code, description, status, created_at')
      .single()

    if (error?.code === '23505') {
      return NextResponse.json({ error: 'This item code already exists for this employee and period' }, { status: 409 })
    }
    if (error?.code === '23503') {
      return NextResponse.json({ error: 'Employee does not belong to this client' }, { status: 422 })
    }
    if (error) return NextResponse.json({ error: 'Payroll item could not be created' }, { status: 422 })
    return NextResponse.json({ item: data }, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
