export type JsonPrimitive = string | number | boolean | null
export type JsonValue = JsonPrimitive | JsonObject | JsonValue[]
export type JsonObject = { [key: string]: JsonValue }

export type ConnectorScope = 'internal' | 'client'
export type ConnectorHealthStatus = 'healthy' | 'degraded' | 'unavailable'
export type ConnectorExecutionStatus = 'succeeded' | 'accepted'

export interface IntegrationConnectorMetadata {
  key: string
  version: number
  scope: ConnectorScope
  capabilities: readonly string[]
}

export interface IntegrationConnectorContext {
  tenantId: string
  actorUserId: string | null
  correlationId: string
  idempotencyKey: string
  configuration: Readonly<JsonObject>
  /**
   * Opaque reference to a secret held by the server-side secret manager.
   * Raw credentials must never be placed in this context or connector config.
   */
  secretReference?: string
}

export interface IntegrationConnectorHealth {
  status: ConnectorHealthStatus
  checkedAt: string
  code?: string
}

export interface IntegrationConnectorResult {
  status: ConnectorExecutionStatus
  externalReference?: string
  output?: JsonObject
}

export interface IntegrationConnector {
  readonly metadata: IntegrationConnectorMetadata
  healthCheck(context: IntegrationConnectorContext): Promise<IntegrationConnectorHealth>
  execute(
    operation: string,
    input: JsonObject,
    context: IntegrationConnectorContext,
  ): Promise<IntegrationConnectorResult>
}

export class IntegrationConnectorError extends Error {
  constructor(
    public readonly code: string,
    public readonly retryable: boolean,
    message: string,
  ) {
    super(message)
    this.name = 'IntegrationConnectorError'
  }
}
