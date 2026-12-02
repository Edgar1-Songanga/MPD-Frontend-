import { NextRequest, NextResponse } from 'next/server'
import { requirePlatformPermission } from '@/lib/platform/auth'
import { assertSameOrigin } from '@/lib/platform/csrf'
import { assertPlatformOperation } from '@/lib/platform/operations'
import { platformApiError } from '@/lib/platform/api-error'
import { createServiceClient } from '@/lib/supabase/service'

const allowedRoles = new Set(['owner', 'admin', 'support', 'auditor'])
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function GET() {
  try {
    await requirePlatformPermission('platform.admins.read')
    await assertPlatformOperation('administrator_management', 'read')
    const service = createServiceClient()

    const [{ data: admins, error: adminsError }, { data: users, error: usersError }] =
      await Promise.all([
        service
          .from('platform_admins')
          .select('user_id, role, status, created_by, created_at, updated_at')
          .order('created_at', { ascending: true }),
        service.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      ])

    if (adminsError || usersError) {
      throw new Error('Unable to load platform administrator directory')
    }

    const userById = new Map((users?.users ?? []).map((user) => [user.id, user]))

    return NextResponse.json({
      administrators: (admins ?? []).map((admin) => {
        const user = userById.get(admin.user_id)
        return {
          userId: admin.user_id,
          email: user?.email ?? null,
          emailConfirmed: Boolean(user?.email_confirmed_at),
          lastSignInAt: user?.last_sign_in_at ?? null,
          role: admin.role,
          status: admin.status,
          createdBy: admin.created_by,
          createdAt: admin.created_at,
          updatedAt: admin.updated_at,
        }
      }),
    })
  } catch (error) {
    return platformApiError(error)
  }
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request)
    const actor = await requirePlatformPermission('platform.admins.create')
    await assertPlatformOperation('administrator_management', 'write')
    const body = await request.json().catch(() => null)

    const email =
      typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
    const role = typeof body?.role === 'string' ? body.role : ''

    if (!email || email.length > 254 || !emailPattern.test(email)) {
      return NextResponse.json({ error: 'A valid email address is required' }, { status: 400 })
    }

    if (!allowedRoles.has(role)) {
      return NextResponse.json({ error: 'A valid platform role is required' }, { status: 400 })
    }

    const service = createServiceClient()
    const correlationId = crypto.randomUUID()
    const appUrl = process.env.APP_URL ?? request.nextUrl.origin
    const { data: invitation, error: invitationError } =
      await service.auth.admin.inviteUserByEmail(email, {
        redirectTo: `${appUrl}/auth/callback?next=/`,
      })

    if (invitationError || !invitation.user) {
      return NextResponse.json(
        { error: 'The invitation could not be created. The address may already have an account.' },
        { status: 409 }
      )
    }

    const { error: registrationError } = await service.rpc('platform_admin_create', {
      p_user_id: invitation.user.id,
      p_role: role,
      p_actor_user_id: actor.user.id,
      p_correlation_id: correlationId,
    })

    if (registrationError) {
      const { error: cleanupError } = await service.auth.admin.deleteUser(invitation.user.id)

      // Invitation delivery happens before the audited database write. If the
      // compensating delete fails, surface a reconciliation reference instead
      // of silently leaving an invited identity without a platform role.
      console.error('Platform administrator invitation compensation failed', {
        correlationId,
        cleanupFailed: Boolean(cleanupError),
      })

      if (cleanupError) {
        return NextResponse.json(
          {
            error: 'Administrator registration failed and the invited identity requires reconciliation',
            correlationId,
          },
          { status: 500 }
        )
      }

      throw new Error('The invitation was sent but administrator registration failed')
    }

    return NextResponse.json(
      { userId: invitation.user.id, email, role, status: 'active', correlationId },
      { status: 201 }
    )
  } catch (error) {
    return platformApiError(error)
  }
}
