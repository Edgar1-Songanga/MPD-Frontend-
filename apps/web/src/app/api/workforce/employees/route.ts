import { NextRequest, NextResponse } from 'next/server'
import { requirePlatformPermission } from '@/lib/platform/auth'
import { assertSameOrigin } from '@/lib/platform/csrf'
import { assertPlatformOperation } from '@/lib/platform/operations'
import { platformApiError } from '@/lib/platform/api-error'

export async function GET() {
  try {
    await requirePlatformPermission('workforce.read')
    await assertPlatformOperation('workforce', 'read')

    return NextResponse.json(
      { error: 'Workforce persistence is not yet implemented for this operation' },
      { status: 501 }
    )
  } catch (error) {
    return platformApiError(error)
  }
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request)
    await requirePlatformPermission('workforce.manage')
    await assertPlatformOperation('workforce', 'write')

    return NextResponse.json(
      { error: 'Workforce persistence is not yet implemented for this operation' },
      { status: 501 }
    )
  } catch (error) {
    return platformApiError(error)
  }
}
