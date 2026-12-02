import type {
  IntegrationConnector,
  IntegrationConnectorMetadata,
} from './types.js'

const connectorKeyPattern = /^[a-z][a-z0-9-]{1,79}$/

function validateMetadata(metadata: IntegrationConnectorMetadata): void {
  if (!connectorKeyPattern.test(metadata.key)) {
    throw new Error('Connector key must be a stable lowercase identifier')
  }
  if (!Number.isInteger(metadata.version) || metadata.version < 1) {
    throw new Error('Connector version must be a positive integer')
  }
  if (!['internal', 'client'].includes(metadata.scope)) {
    throw new Error('Connector scope is invalid')
  }
  if (
    metadata.capabilities.length === 0 ||
    metadata.capabilities.some((capability) => !/^[a-z][a-z0-9_.-]{1,79}$/.test(capability)) ||
    new Set(metadata.capabilities).size !== metadata.capabilities.length
  ) {
    throw new Error('Connector capabilities must be valid and unique')
  }
}

export class IntegrationConnectorRegistry {
  private readonly connectors = new Map<string, IntegrationConnector>()

  register(connector: IntegrationConnector): void {
    validateMetadata(connector.metadata)
    if (this.connectors.has(connector.metadata.key)) {
      throw new Error(`Connector "${connector.metadata.key}" is already registered`)
    }
    this.connectors.set(connector.metadata.key, connector)
  }

  get(key: string): IntegrationConnector | undefined {
    return this.connectors.get(key)
  }

  list(): IntegrationConnectorMetadata[] {
    return [...this.connectors.values()].map(({ metadata }) => ({
      ...metadata,
      capabilities: [...metadata.capabilities],
    }))
  }
}
