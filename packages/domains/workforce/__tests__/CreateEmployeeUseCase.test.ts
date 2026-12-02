import { describe, expect, it, vi } from 'vitest'
import { CreateEmployeeUseCase } from '../src/application/use-cases/CreateEmployeeUseCase.js'
import type { RequestContext, PermissionService } from '@magestade/core'

function context(): RequestContext {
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

describe('CreateEmployeeUseCase', () => {
  it('checks permission, persists with tenant context and publishes a correlated event', async () => {
    const employee = {
      id: 'employee-1',
      clientId: 'company-1',
      employeeNumber: 'EMP-001',
      startDate: '2026-12-01',
      employeeNumber: 'EMP-001',
      startDate: '2026-12-01',
      firstName: 'Ana',
      lastName: 'Silva',
      email: 'ana@example.test',
      phone: '+244900000000',
      department: 'Operations',
      jobTitle: 'Coordinator',
    }
    const employeeService = {
      createEmployee: vi.fn().mockResolvedValue(employee),
    }
    const eventBus = { publish: vi.fn().mockResolvedValue(undefined) }
    const permissionService = {
      checkPermission: vi.fn().mockResolvedValue(true),
    } as unknown as PermissionService

    const useCase = new CreateEmployeeUseCase(
      employeeService,
      eventBus,
      permissionService
    )

    const result = await useCase.execute(context(), {
      firstName: 'Ana',
      lastName: 'Silva',
      email: 'ana@example.test',
      phone: '+244900000000',
      department: 'Operations',
      jobTitle: 'Coordinator',
    })

    expect(permissionService.checkPermission).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1' }),
      'manage',
      'workforce'
    )
    expect(employeeService.createEmployee).toHaveBeenCalledWith({
      clientId: 'company-1',
      employeeNumber: 'EMP-001',
      startDate: '2026-12-01',
      firstName: 'Ana',
      lastName: 'Silva',
      email: 'ana@example.test',
      phone: '+244900000000',
      department: 'Operations',
      jobTitle: 'Coordinator',
    })
    expect(eventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'workforce.employee.created',
        aggregateId: 'employee-1',
        correlationId: 'correlation-1',
        data: expect.objectContaining({ clientId: 'company-1', employeeNumber: 'EMP-001' }),
      })
    )
    expect(result).toEqual(employee)
  })

  it('does not write when the permission check fails', async () => {
    const employeeService = { createEmployee: vi.fn() }
    const eventBus = { publish: vi.fn() }
    const permissionService = {
      checkPermission: vi.fn().mockResolvedValue(false),
    } as unknown as PermissionService

    const useCase = new CreateEmployeeUseCase(
      employeeService,
      eventBus,
      permissionService
    )

    await expect(useCase.execute(context(), {
      firstName: 'Ana',
      lastName: 'Silva',
      email: 'ana@example.test',
      phone: '+244900000000',
      department: 'Operations',
      jobTitle: 'Coordinator',
    })).rejects.toThrow('cannot manage workforce')

    expect(employeeService.createEmployee).not.toHaveBeenCalled()
    expect(eventBus.publish).not.toHaveBeenCalled()
  })

  it('rejects invalid employee data before persistence', async () => {
    const employeeService = { createEmployee: vi.fn() }
    const eventBus = { publish: vi.fn() }
    const permissionService = {
      checkPermission: vi.fn().mockResolvedValue(true),
    } as unknown as PermissionService

    const useCase = new CreateEmployeeUseCase(
      employeeService,
      eventBus,
      permissionService
    )

    await expect(useCase.execute(context(), {
      firstName: '',
      lastName: 'Silva',
      email: 'not-an-email',
      phone: '+244900000000',
      department: 'Operations',
      jobTitle: 'Coordinator',
    })).rejects.toThrow()

    expect(employeeService.createEmployee).not.toHaveBeenCalled()
  })
})
