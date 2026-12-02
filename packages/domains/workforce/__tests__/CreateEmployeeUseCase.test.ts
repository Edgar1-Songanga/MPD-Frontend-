import { describe, expect, it, vi } from 'vitest'
import { CreateEmployeeUseCase } from '../src/application/use-cases/CreateEmployeeUseCase.js'
import type { RequestContext, PermissionService } from '@magestade/core'

function context(): RequestContext {
  return {
    tenantId: 'client-1',
    userId: 'user-1',
    userEmail: 'operator@example.test',
    userRoles: [],
    permissions: [],
    traceId: 'trace-1',
    correlationId: 'correlation-1',
    timestamp: new Date('2026-12-02T00:00:00.000Z'),
    ipAddress: '127.0.0.1',
    userAgent: 'unit-test',
  }
}

const validInput = {
  employeeNumber: 'EMP-001',
  startDate: '2026-12-01',
  firstName: 'Ana',
  lastName: 'Silva',
  email: 'ana@example.test',
  phone: '+244900000000',
  department: 'Operations',
  jobTitle: 'Coordinator',
}

describe('CreateEmployeeUseCase', () => {
  it('checks permission and persists the employee against the client tenant', async () => {
    const employee = { id: 'employee-1', clientId: 'client-1', ...validInput }
    const employeeService = { createEmployee: vi.fn().mockResolvedValue(employee) }
    const permissionService = {
      checkPermission: vi.fn().mockResolvedValue(true),
    } as unknown as PermissionService

    const useCase = new CreateEmployeeUseCase(employeeService, permissionService)
    const result = await useCase.execute(context(), validInput)

    expect(permissionService.checkPermission).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1' }),
      'manage',
      'workforce'
    )
    expect(employeeService.createEmployee).toHaveBeenCalledWith({
      clientId: 'client-1',
      ...validInput,
    })
    expect(result).toEqual(employee)
  })

  it('does not write when the permission check fails', async () => {
    const employeeService = { createEmployee: vi.fn() }
    const permissionService = {
      checkPermission: vi.fn().mockResolvedValue(false),
    } as unknown as PermissionService

    const useCase = new CreateEmployeeUseCase(employeeService, permissionService)

    await expect(useCase.execute(context(), validInput)).rejects.toThrow('cannot manage workforce')
    expect(employeeService.createEmployee).not.toHaveBeenCalled()
  })

  it('rejects invalid employee data before persistence', async () => {
    const employeeService = { createEmployee: vi.fn() }
    const permissionService = {
      checkPermission: vi.fn().mockResolvedValue(true),
    } as unknown as PermissionService
    const useCase = new CreateEmployeeUseCase(employeeService, permissionService)

    await expect(useCase.execute(context(), {
      ...validInput,
      firstName: '',
      email: 'not-an-email',
    })).rejects.toThrow()

    expect(employeeService.createEmployee).not.toHaveBeenCalled()
  })

  it('rejects impossible calendar dates', async () => {
    const employeeService = { createEmployee: vi.fn() }
    const permissionService = {
      checkPermission: vi.fn().mockResolvedValue(true),
    } as unknown as PermissionService
    const useCase = new CreateEmployeeUseCase(employeeService, permissionService)

    await expect(useCase.execute(context(), {
      ...validInput,
      startDate: '2026-02-30',
    })).rejects.toThrow()

    expect(employeeService.createEmployee).not.toHaveBeenCalled()
  })
})
