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

const emailPattern = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/\nconst uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const datePattern = /^\d{4}-\d{2}-\d{2}$/

function errorResponse(error: unknown) {
  if (error instanceof ClientOperatorAuthorizationError) {
    return NextResponse.json({ error: error.message }, { status: error.status })
  }
  if (error instanceof ClientOperationUnavailableError) {
    return NextResponse.json({ error: error.message }, { status: 503 })
  }
  return NextResponse.json({ error: 'Workforce operation is unavailable' }, { status: 503 })
}

export async function GET(request: NextRequest) {
  try {
    const clientId = request.nextUrl.searchParams.get('clientId')
    if (!clientId || !uuidPattern.test(clientId)) {
      return NextResponse.json({ error: 'A valid clientId is required' }, { status: 400 })
    }

    await requireClientOperatorAccess(clientId, 'read')
    await assertClientOperationEnabled('workforce', 'read')

    const supabase = await createClient() as unknown as SupabaseClient<any>
    const { data, error } = await supabase
      .from('client_employees')
      .select('id, client_id, employee_number, first_name, last_name, work_email, phone, department, job_title, start_date, end_date, employment_status, created_at, updated_at')
      .eq('client_id', clientId)
      .order('last_name', { ascending: true })
      .order('first_name', { ascending: true })
      .limit(500)

    if (error) return NextResponse.json({ error: 'Unable to load employee records' }, { status: 503 })
    return NextResponse.json({ employees: data ?? [] })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request)
    const body: unknown = await request.json()
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid employee payload' }, { status: 400 })
    }

    const input = body as Record<string, unknown>
    const clientId = input.clientId
    const employeeNumber = input.employeeNumber
    const firstName = input.firstName
    const lastName = input.lastName
    const workEmail = input.workEmail ?? null
    const phone = input.phone ?? null
    const department = input.department
    const jobTitle = input.jobTitle
    const startDate = input.startDate

    if (
      typeof clientId !== 'string' || !uuidPattern.test(clientId) ||
      typeof employeeNumber !== 'string' || employeeNumber.trim().length < 2 || employeeNumber.length > 40 ||
      typeof firstName !== 'string' || firstName.trim().length < 1 || firstName.length > 100 ||
      typeof lastName !== 'string' || lastName.trim().length < 1 || lastName.length > 100 ||
      (workEmail !== null && (typeof workEmail !== 'string' || workEmail.length > 254 || (workEmail.trim() !== '' && !emailPattern.test(workEmail.trim())))) ||
      (phone !== null && (typeof phone !== 'string' || phone.length > 40)) ||
      typeof department !== 'string' || department.trim().length < 1 || department.length > 120 ||
      typeof jobTitle !== 'string' || jobTitle.trim().length < 1 || jobTitle.length > 120 ||
      typeof startDate !== 'string' || !datePattern.test(startDate) ||
      Number.isNaN(Date.parse(startDate + 'T00:00:00.000Z')) ||
      new Date(startDate + 'T00:00:00.000Z').toISOString().slice(0, 10) !== startDate
    ) {
      return NextResponse.json({ error: 'Employee fields are invalid' }, { status: 400 })
    }

    const operator = await requireClientOperatorAccess(clientId, 'operate')
    await assertClientOperationEnabled('workforce', 'write')

    const supabase = await createClient() as unknown as SupabaseClient<any>
    const { data, error } = await supabase
      .from('client_employees')
      .insert({
        client_id: clientId,
        employee_number: employeeNumber.trim(),
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        work_email: typeof workEmail === 'string' && workEmail.trim() ? workEmail.trim() : null,
        phone: typeof phone === 'string' && phone.trim() ? phone.trim() : null,
        department: department.trim(),
        job_title: jobTitle.trim(),
        start_date: startDate,
        employment_status: 'draft',
        created_by: operator.user.id,
        updated_by: operator.user.id,
      })
      .select('id, client_id, employee_number, first_name, last_name, employment_status, created_at')
      .single()

    if (error?.code === '23505') {
      return NextResponse.json({ error: 'Employee number or work email already exists for this client' }, { status: 409 })
    }
    if (error) {
      return NextResponse.json({ error: 'Employee record could not be created' }, { status: 422 })
    }

    return NextResponse.json({ employee: data }, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
