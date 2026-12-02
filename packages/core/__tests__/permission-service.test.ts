import { describe, expect, it, vi } from 'vitest'
import { PermissionService, type PermissionRepository } from '../src/rbac/permission-service.js'
import type { RequestContext } from '../src/types/index.js'

function requestContext(): RequestContext {
  return {
    tenantId: 'company-1',
    userId: 'user-1',
    userEmail: 'admin@example.test',
    userRoles: [],
    permissions: [],
    traceId: 'trace-1',
    correlationId: 'correlation-1',
    timestamp: new Date('2026-12-02T00:00:00.000Z'),
    ipAddress: '127.0.0.1',
    userAgent: 'unit-test',
  }
}

describe('PermissionService', () => {
  it('resolves permissions from the trusted repository, not request arrays', async () => {
    const repository: PermissionRepository = {
      hasPermission: vi.fn().mockResolvedValue(true),
      hasRole: vi.fn().mockResolvedValue(false),
    }
    const service = new PermissionService(repository)

    const allowed = await service.checkPermission(
      requestContext(),
      'manage',
      'workforce'
    )

    expect(allowed).toBe(true)
    expect(repository.hasPermission).toHaveBeenCalledWith(
      'user-1',
      'workforce.manage'
    )
  })

  it('denies access when the repository does not grant the permission', async () => {
    const repository: PermissionRepository = {
      hasPermission: vi.fn().mockResolvedValue(false),
      hasRole: vi.fn().mockResolvedValue(false),
    }
    const service = new PermissionService(repository)

    await expect(
      service.checkPermission(requestContext(), 'delete', 'billing')
    ).resolves.toBe(false)
  })

  it('checks roles through the trusted repository', async () => {
    const repository: PermissionRepository = {
      hasPermission: vi.fn().mockResolvedValue(false),
      hasRole: vi.fn().mockResolvedValue(true),
    }
    const service = new PermissionService(repository)

    await expect(
      service.checkRole(requestContext(), 'owner')
    ).resolves.toBe(true)
    expect(repository.hasRole).toHaveBeenCalledWith('user-1', 'owner')
  })
})
