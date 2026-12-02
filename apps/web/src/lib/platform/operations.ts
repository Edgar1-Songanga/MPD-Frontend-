import 'server-only'

import { createClient } from '@/lib/supabase/server'

export class PlatformOperationUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PlatformOperationUnavailableError'
  }
}

export async function assertPlatformOperation(
  operationKey: string,
  access: 'read' | 'write'
) {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('platform_operation_controls')
    .select('operational_state, implementation_state, maintenance_message')
    .eq('operation_key', operationKey)
    .maybeSingle()

  if (error) {
    throw new Error('Unable to verify the operational state')
  }

  if (!data) {
    throw new PlatformOperationUnavailableError('This operation is not registered in the control plane')
  }

  if (data.implementation_state !== 'available') {
    throw new PlatformOperationUnavailableError('This operation is not enabled because its implementation has not been validated')
  }

  if (data.operational_state === 'enabled') return data
  if (data.operational_state === 'read_only' && access === 'read') return data

  if (data.operational_state === 'maintenance') {
    throw new PlatformOperationUnavailableError(
      data.maintenance_message || 'This operation is temporarily under maintenance'
    )
  }

  if (data.operational_state === 'read_only') {
    throw new PlatformOperationUnavailableError('This operation is currently read-only')
  }

  throw new PlatformOperationUnavailableError('This operation is currently disabled')
}
