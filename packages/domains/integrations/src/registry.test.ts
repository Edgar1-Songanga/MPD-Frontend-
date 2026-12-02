import { describe, expect, it } from 'vitest'
import { IntegrationConnectorRegistry } from './registry.js'
import type { IntegrationConnector } from './types.js'

function connector(key = 'internal-service'): IntegrationConnector {
  return {
    metadata: {
      key,
      version: 1,
      scope: 'internal',
      capabilities: ['health.read', 'records.sync'],
    },
    async healthCheck() {
      return { status: 'healthy', checkedAt: new Date(0).toISOString() }
    },
    async execute() {
      return { status: 'succeeded', output: { accepted: true } }
    },
  }
}

describe('IntegrationConnectorRegistry', () => {
  it('registers and resolves a connector by stable key', () => {
    const registry = new IntegrationConnectorRegistry()
    const value = connector()
    registry.register(value)

    expect(registry.get('internal-service')).toBe(value)
    expect(registry.list()).toEqual([{
      key: 'internal-service',
      version: 1,
      scope: 'internal',
      capabilities: ['health.read', 'records.sync'],
    }])
  })

  it('rejects duplicate connector keys', () => {
    const registry = new IntegrationConnectorRegistry()
    registry.register(connector())
    expect(() => registry.register(connector())).toThrow(/already registered/)
  })

  it('rejects invalid or duplicate capabilities', () => {
    const registry = new IntegrationConnectorRegistry()
    const value = connector()
    expect(() => registry.register({
      ...value,
      metadata: { ...value.metadata, capabilities: ['records.sync', 'records.sync'] },
    })).toThrow(/capabilities/)
    expect(registry.list()).toHaveLength(0)
  })

  it('returns a defensive copy of metadata capabilities', () => {
    const registry = new IntegrationConnectorRegistry()
    registry.register(connector())
    const listed = registry.list()
    ;(listed[0].capabilities as string[]).push('secrets.read')
    expect(registry.list()[0].capabilities).not.toContain('secrets.read')
  })
})
