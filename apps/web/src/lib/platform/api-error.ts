import { NextResponse } from 'next/server'
import { PlatformAuthorizationError } from './auth'
import { PlatformOperationUnavailableError } from './operations'

export function platformApiError(error: unknown) {
  if (error instanceof PlatformAuthorizationError) {
    return NextResponse.json(
      { error: error.message },
      { status: error.status }
    )
  }

  if (error instanceof PlatformOperationUnavailableError) {
    return NextResponse.json(
      { error: error.message },
      { status: 503 }
    )
  }

  console.error('Platform API request failed', error)

  return NextResponse.json(
    { error: 'The requested operation could not be completed' },
    { status: 500 }
  )
}
