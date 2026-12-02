import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { requireClientOperatorAccess, ClientOperatorAuthorizationError, assertClientOperationEnabled, ClientOperationUnavailableError } from '@/lib/client/operators'
import { assertSameOrigin } from '@/lib/platform/csrf'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function errorResponse(error: unknown) {
  if (error instanceof ClientOperatorAuthorizationError) return NextResponse.json({ error: error.message }, { status: error.status })
  if (error instanceof ClientOperationUnavailableError) return NextResponse.json({ error: error.message }, { status: 503 })
  return NextResponse.json({ error: 'Academy enrolment is unavailable' }, { status: 503 })
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request)
    const body: unknown = await request.json()
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return NextResponse.json({ error: 'Invalid enrolment payload' }, { status: 400 })
    const input = body as Record<string, unknown>
    const clientId = input.clientId
    const programId = input.programId
    const employeeId = input.employeeId

    if (
      typeof clientId !== 'string' || !uuidPattern.test(clientId) ||
      typeof programId !== 'string' || !uuidPattern.test(programId) ||
      typeof employeeId !== 'string' || !uuidPattern.test(employeeId)
    ) return NextResponse.json({ error: 'Valid client, programme and employee identifiers are required' }, { status: 400 })

    const operator = await requireClientOperatorAccess(clientId, 'operate')
    await assertClientOperationEnabled('academy', 'write')
    const supabase = await createClient() as unknown as SupabaseClient<any>

    const { data, error } = await supabase
      .from('client_training_enrollments')
      .insert({
        client_id: clientId,
        program_id: programId,
        employee_id: employeeId,
        status: 'invited',
        progress_percent: 0,
        created_by: operator.user.id,
        updated_by: operator.user.id,
      })
      .select('id, client_id, program_id, employee_id, status, progress_percent, invited_at, created_at')
      .single()

    if (error?.code === '23505') return NextResponse.json({ error: 'Employee already has an enrolment in this programme' }, { status: 409 })
    if (error?.code === '23514' || error?.code === '55000') return NextResponse.json({ error: 'Programme capacity, publication or employee status prevents enrolment' }, { status: 409 })
    if (error) return NextResponse.json({ error: 'Training enrolment could not be created' }, { status: 422 })
    return NextResponse.json({ enrolment: data }, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
