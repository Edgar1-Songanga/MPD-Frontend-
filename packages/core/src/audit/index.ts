export interface AuditRecord {
  actorId: string
  action: string
  resourceType: string
  resourceId?: string
  outcome: 'SUCCESS' | 'FAILURE'
  correlationId: string
  occurredAt: Date
  metadata?: Record<string, unknown>
}

export interface AuditWriter {
  write(record: AuditRecord): Promise<void>
}

export class AuditService {
  constructor(private readonly writer: AuditWriter) {}

  async record(
    input: Omit<AuditRecord, 'occurredAt'> & { occurredAt?: Date }
  ): Promise<void> {
    if (!input.actorId.trim()) throw new Error('Audit actorId is required')
    if (!input.action.trim()) throw new Error('Audit action is required')
    if (!input.resourceType.trim()) {
      throw new Error('Audit resourceType is required')
    }
    if (!input.correlationId.trim()) {
      throw new Error('Audit correlationId is required')
    }

    await this.writer.write({
      ...input,
      occurredAt: input.occurredAt ?? new Date(),
    })
  }
}
