import 'server-only'

import type { Json } from '@magestade/db'
import { createServiceClient } from '@/lib/supabase/service'

export interface PlatformAuditEvent {
  actorUserId: string | null
  action: string
  resourceType: string
  resourceId?: string | null
  outcome: 'success' | 'failure' | 'blocked'
  metadata?: Json
  correlationId: string
}

export async function recordPlatformAuditEvent(event: PlatformAuditEvent) {
  const service = createServiceClient()
  const { data, error } = await service.rpc('platform_audit_append', {
    p_actor_user_id: (event.actorUserId ?? null) as unknown as string,
    p_action: event.action,
    p_resource_type: event.resourceType,
    p_resource_id: (event.resourceId ?? null) as unknown as string,
    p_outcome: event.outcome,
    p_metadata: event.metadata ?? {},
    p_correlation_id: event.correlationId,
  })

  if (error) {
    throw new Error('The platform audit event could not be persisted')
  }

  return data as string
}
