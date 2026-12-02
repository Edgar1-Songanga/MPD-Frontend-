export class SecurityConfigurationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SecurityConfigurationError'
  }
}

export function requireEnvironmentVariable(
  name: string,
  environment: NodeJS.ProcessEnv = process.env
): string {
  const value = environment[name]?.trim()
  if (!value) {
    throw new SecurityConfigurationError(
      `Required environment variable is missing: ${name}`
    )
  }
  return value
}

export function assertSecureProductionUrl(
  value: string,
  variableName: string
): URL {
  let parsed: URL

  try {
    parsed = new URL(value)
  } catch {
    throw new SecurityConfigurationError(
      `${variableName} must be a valid absolute URL`
    )
  }

  if (process.env.NODE_ENV === 'production' && parsed.protocol !== 'https:') {
    throw new SecurityConfigurationError(
      `${variableName} must use HTTPS in production`
    )
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new SecurityConfigurationError(
      `${variableName} must use HTTP or HTTPS`
    )
  }

  return parsed
}
