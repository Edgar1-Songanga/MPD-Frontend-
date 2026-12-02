import type { RequestContext } from '../types/index.js'

export interface PermissionRepository {
  hasPermission(userId: string, permissionKey: string): Promise<boolean>
  hasRole(userId: string, role: string): Promise<boolean>
}

/**
 * Permission checks must query a trusted server-side repository.
 * Never authorize from permissions or roles supplied by a browser request.
 */
export class PermissionService {
  constructor(private readonly repository: PermissionRepository) {}

  async checkPermission(
    context: RequestContext,
    action: string,
    resource: string
  ): Promise<boolean> {
    const permissionKey = `${resource}.${action}`
    return this.repository.hasPermission(context.userId, permissionKey)
  }

  async checkRole(context: RequestContext, role: string): Promise<boolean> {
    return this.repository.hasRole(context.userId, role)
  }
}
