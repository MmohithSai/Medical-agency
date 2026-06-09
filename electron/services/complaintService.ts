import type {
  ComplaintDTO,
  ComplaintInput,
  ComplaintResolveInput,
  ComplaintQuery
} from '@shared/dto'
import type { ComplaintType, ComplaintStatus } from '@shared/enums'
import type { Complaint } from '../../src/generated/prisma/client'
import { getPrisma } from '../db/client'
import { requireUserId } from './authService'
import { dateRangeFromInput } from '../lib/dateRange'
import { complaintInputSchema, complaintResolveInputSchema, complaintQuerySchema } from './validation'
import { NotFoundError, ValidationError } from '../lib/errors'

function toDTO(c: Complaint): ComplaintDTO {
  return {
    id: c.id,
    type: c.type as ComplaintType,
    customerId: c.customerId,
    customerName: c.customerName,
    invoiceId: c.invoiceId,
    invoiceNumber: c.invoiceNumber,
    description: c.description,
    status: c.status as ComplaintStatus,
    resolution: c.resolution,
    resolvedAt: c.resolvedAt ? c.resolvedAt.toISOString() : null,
    handledBy: c.handledBy,
    createdBy: c.createdBy,
    createdAt: c.createdAt.toISOString()
  }
}

export const complaintService = {
  async create(input: ComplaintInput): Promise<ComplaintDTO> {
    const data = complaintInputSchema.parse(input)
    const createdBy = requireUserId()
    const prisma = getPrisma()

    let invoiceNumber = ''
    let customerId = data.customerId ?? null
    let customerName = data.customerName
    if (data.invoiceId) {
      const inv = await prisma.invoice.findUnique({ where: { id: data.invoiceId }, include: { customer: true } })
      if (!inv) throw new NotFoundError('Linked invoice not found')
      invoiceNumber = inv.invoiceNumber
      customerId = customerId ?? inv.customerId
      if (!customerName.trim()) customerName = inv.customer.name
    }

    const row = await prisma.complaint.create({
      data: {
        type: data.type,
        customerId,
        customerName,
        invoiceId: data.invoiceId ?? null,
        invoiceNumber,
        description: data.description,
        status: 'OPEN',
        createdBy
      }
    })
    return toDTO(row)
  },

  /** Move a complaint along OPEN → IN_PROGRESS → RESOLVED. RESOLVED requires a resolution + stamps resolvedAt. */
  async setStatus(id: string, input: ComplaintResolveInput): Promise<ComplaintDTO> {
    const data = complaintResolveInputSchema.parse(input)
    requireUserId()
    const prisma = getPrisma()
    const existing = await prisma.complaint.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError('Complaint not found')
    if (data.status === 'RESOLVED' && !data.resolution.trim()) {
      throw new ValidationError('Record how the complaint was resolved.')
    }

    const patch: Record<string, unknown> = { status: data.status }
    if (data.handledBy.trim()) patch.handledBy = data.handledBy
    if (data.status === 'RESOLVED') {
      patch.resolution = data.resolution
      patch.resolvedAt = new Date()
    } else {
      // Reopening clears the resolution timestamp.
      patch.resolvedAt = null
    }

    const row = await prisma.complaint.update({ where: { id }, data: patch })
    return toDTO(row)
  },

  async list(query: ComplaintQuery = {}): Promise<ComplaintDTO[]> {
    const q = complaintQuerySchema.parse(query)
    const where: Record<string, unknown> = {}
    if (q.from && q.to) where.createdAt = dateRangeFromInput(q.from, q.to)
    if (q.type) where.type = q.type
    if (q.status) where.status = q.status
    if (q.search && q.search.trim()) {
      const s = q.search.trim()
      where.OR = [
        { customerName: { contains: s } },
        { description: { contains: s } },
        { invoiceNumber: { contains: s } }
      ]
    }
    const rows = await getPrisma().complaint.findMany({ where, orderBy: { createdAt: 'desc' } })
    return rows.map(toDTO)
  }
}
