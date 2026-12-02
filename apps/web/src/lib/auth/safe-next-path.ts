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
    const destination = new URL(value, baseOrigin)
    if (destination.origin !== baseOrigin) return '/'
    return `${destination.pathname}${destination.search}${destination.hash}`
  } catch {
    return '/'
  }
}
