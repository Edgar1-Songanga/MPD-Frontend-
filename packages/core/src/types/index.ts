export interface RequestContext {
  tenantId: string
  userId: string
  userEmail: string
  // These arrays must be populated from trusted server-side records only.
  // Never copy role or permission claims directly from a browser request.
  userRoles: string[]
  permissions: string[]
  traceId: string
  correlationId: string
  timestamp: Date
  ipAddress: string
  userAgent: string
}

export interface DomainEvent {
  id: string
  type: string
  aggregateId: string
  aggregateType: string
  data: Record<string, unknown>
  timestamp: Date
  version: number
  causedBy: string
  correlationId: string
}
