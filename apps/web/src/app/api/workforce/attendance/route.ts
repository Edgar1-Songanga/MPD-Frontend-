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
const allowedStatuses = ['present', 'absent', 'leave', 'remote', 'holiday']

function validCalendarDate(value: string) {
  if (!datePattern.test(value)) return false
  const date = new Date(value + 'T00:00:00.000Z')
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function validTimestamp(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value))
}

function errorResponse(error: unknown) {
  if (error instanceof ClientOperatorAuthorizationError) {
    return NextResponse.json({ error: error.message }, { status: error.status })
  }
  if (error instanceof ClientOperationUnavailableError) {
    return NextResponse.json({ error: error.message }, { status: 503 })
  }
  return NextResponse.json({ error: 'Workforce attendance is unavailable' }, { status: 503 })
}

export async function GET(request: NextRequest) {
  try {
    const clientId = request.nextUrl.searchParams.get('clientId')
    const from = request.nextUrl.searchParams.get('from')
    const to = request.nextUrl.searchParams.get('to')
    if (!clientId || !uuidPattern.test(clientId)) {
      return NextResponse.json({ error: 'A valid clientId is required' }, { status: 400 })
    }
    if ((from && !validCalendarDate(from)) || (to && !validCalendarDate(to))) {
      return NextResponse.json({ error: 'Date filters must use YYYY-MM-DD' }, { status: 400 })
    }
    if (from && to && from > to) {
      return NextResponse.json({ error: 'The date range is invalid' }, { status: 400 })
    }

    await requireClientOperatorAccess(clientId, 'read')
    await assertClientOperationEnabled('workforce', 'read')

    const supabase = await createClient() as unknown as SupabaseClient<any>
    let query = supabase
      .from('client_attendance_entries')
      .select('id, client_id, employee_id, work_date, clock_in, clock_out, break_minutes, attendance_status, source, notes, created_at, updated_at')
      .eq('client_id', clientId)
      .order('work_date', { ascending: false })
      .limit(500)

    if (from) query = query.gte('work_date', from)
    if (to) query = query.lte('work_date', to)

    const { data, error } = await query
    if (error) return NextResponse.json({ error: 'Unable to load attendance records' }, { status: 503 })
    return NextResponse.json({ attendance: data ?? [] })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request)
    const body: unknown = await request.json()
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid attendance payload' }, { status: 400 })
    }

    const input = body as Record<string, unknown>
    const clientId = input.clientId
    const employeeId = input.employeeId
    const workDate = input.workDate
    const clockIn = input.clockIn ?? null
    const clockOut = input.clockOut ?? null
    const breakMinutes = input.breakMinutes ?? 0
    const attendanceStatus = input.attendanceStatus
    const notes = input.notes ?? ''

    if (
      typeof clientId !== 'string' || !uuidPattern.test(clientId) ||
      typeof employeeId !== 'string' || !uuidPattern.test(employeeId) ||
      typeof workDate !== 'string' || !validCalendarDate(workDate) ||
      (clockIn !== null && !validTimestamp(clockIn)) ||
      (clockOut !== null && !validTimestamp(clockOut)) ||
      (typeof clockIn === 'string' && typeof clockOut === 'string' && Date.parse(clockOut) < Date.parse(clockIn)) ||
      !Number.isInteger(breakMinutes) || Number(breakMinutes) < 0 || Number(breakMinutes) > 1440 ||
      typeof attendanceStatus !== 'string' || !allowedStatuses.includes(attendanceStatus) ||
      typeof notes !== 'string' || notes.length > 1000
    ) {
      return NextResponse.json({ error: 'Attendance fields are invalid' }, { status: 400 })
    }

    const operator = await requireClientOperatorAccess(clientId, 'operate')
    await assertClientOperationEnabled('workforce', 'write')

    const supabase = await createClient() as unknown as SupabaseClient<any>
    const { data, error } = await supabase
      .from('client_attendance_entries')
      .insert({
        client_id: clientId,
        employee_id: employeeId,
        work_date: workDate,
        clock_in: clockIn,
        clock_out: clockOut,
        break_minutes: breakMinutes,
        attendance_status: attendanceStatus,
        source: 'manual',
        notes,
        recorded_by: operator.user.id,
      })
      .select('id, client_id, employee_id, work_date, attendance_status, created_at')
      .single()

    if (error?.code === '23505') {
      return NextResponse.json({ error: 'Attendance for this employee and date already exists' }, { status: 409 })
    }
    if (error) {
      return NextResponse.json({ error: 'Attendance record could not be saved' }, { status: 422 })
    }

    return NextResponse.json({ attendance: data }, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
