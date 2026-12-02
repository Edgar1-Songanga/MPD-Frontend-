export function safeNextPath(value: string | null, baseOrigin: string): string {
  if (
    !value ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.startsWith('/\\')
  ) {
    return '/'
  }

  try {
    // WHATWG URL parsing tolerates malformed percent escapes. Validate
    // percent-encoding explicitly before accepting the redirect target.
    decodeURIComponent(value)

    const destination = new URL(value, baseOrigin)
    const expectedOrigin = new URL(baseOrigin).origin

    if (destination.origin !== expectedOrigin) return '/'
    if (destination.username || destination.password) return '/'

    return `${destination.pathname}${destination.search}${destination.hash}`
  } catch {
    return '/'
  }
}
