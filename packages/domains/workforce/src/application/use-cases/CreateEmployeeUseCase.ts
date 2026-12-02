import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { DomainEvent, RequestContext } from '@magestade/core'
import { AuthorizationError } from '@magestade/core'
import type { PermissionService } from '@magestade/core'

const createEmployeeSchema = z.object({
  employeeNumber: z.string().trim().min(2).max(40),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
    const date = new Date(value + 'T00:00:00.000Z')
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  }),
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().min(3).max(40),
  department: z.string().trim().min(1).max(120),
  jobTitle: z.string().trim().min(1).max(120),
})

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>

export interface EmployeeRecord extends CreateEmployeeInput {
  id: string
  clientId: string
}

export interface EmployeeWriter {
  createEmployee(input: CreateEmployeeInput & { clientId: string }): Promise<EmployeeRecord>
}

export interface DomainEventPublisher {
  publish(event: DomainEvent): Promise<void>
}

export class CreateEmployeeUseCase {
  constructor(
    private readonly employeeService: EmployeeWriter,
    private readonly eventBus: DomainEventPublisher,
    private readonly permissionService: PermissionService
  ) {}

  async execute(context: RequestContext, rawInput: CreateEmployeeInput): Promise<EmployeeRecord> {
    const allowed = await this.permissionService.checkPermission(context, 'manage', 'workforce')
    if (!allowed) {
      throw new AuthorizationError('The user cannot manage workforce records')
    }

    const input = createEmployeeSchema.parse(rawInput)
    const employee = await this.employeeService.createEmployee({
      clientId: context.tenantId,
      ...input,
    })

    const event: DomainEvent = {
      id: randomUUID(),
      type: 'workforce.employee.created',
      aggregateId: employee.id,
      aggregateType: 'employee',
      data: {
        employeeId: employee.id,
        clientId: employee.clientId,
        employeeNumber: employee.employeeNumber,
      },
      timestamp: new Date(),
      version: 1,
      causedBy: context.userId,
      correlationId: context.correlationId,
    }

    await this.eventBus.publish(event)
    return employee
  }
}
