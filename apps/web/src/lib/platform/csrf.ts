import type { NextRequest } from 'next/server'
import { PlatformAuthorizationError } from './auth'

export function assertSameOrigin(request: NextRequest): void {
  const origin = request.headers.get('origin')

  if (!origin) {
    throw new PlatformAuthorizationError(403, 'A same-origin request is required')
  }

  let suppliedOrigin: string
  try {
    suppliedOrigin = new URL(origin).origin
  } catch {
    throw new PlatformAuthorizationError(403, 'The request origin is invalid')
  }

  const requestOrigin = request.nextUrl.origin
  const configuredOrigin = process.env.APP_URL
    ? new URL(process.env.APP_URL).origin
    : requestOrigin

  if (suppliedOrigin !== requestOrigin && suppliedOrigin !== configuredOrigin) {
    throw new PlatformAuthorizationError(403, 'Cross-origin platform mutations are not allowed')
  }

  const fetchSite = request.headers.get('sec-fetch-site')
  if (fetchSite && !['same-origin', 'same-site', 'none'].includes(fetchSite)) {
    throw new PlatformAuthorizationError(403, 'Cross-site platform mutations are not allowed')
  }
}
