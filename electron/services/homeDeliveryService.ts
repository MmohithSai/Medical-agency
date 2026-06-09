import type {
  HomeDeliveryDTO,
  HomeDeliveryInput,
  DeliveryStatusInput,
  HomeDeliveryQuery
} from '@shared/dto'
import type { DeliveryStatus } from '@shared/enums'
import type { HomeDelivery } from '../../src/generated/prisma/client'
import { getPrisma } from '../db/client'
import { requireUserId } from './authService'
import { dateRangeFromInput } from '../lib/dateRange'
import { homeDeliveryInputSchema, deliveryStatusInputSchema, homeDeliveryQuerySchema } from './validation'
import { round2 } from '@shared/money'
import { NotFoundError, ValidationError } from '../lib/errors'

function toDTO(d: HomeDelivery): HomeDeliveryDTO {
  return {
    id: d.id,
    invoiceId: d.invoiceId,
    invoiceNumber: d.invoiceNumber,
    customerId: d.customerId,
    customerName: d.customerName,
    address: d.address,
    phone: d.phone,
    deliveryPerson: d.deliveryPerson,
    charge: d.charge,
    status: d.status as DeliveryStatus,
    dispatchedAt: d.dispatchedAt ? d.dispatchedAt.toISOString() : null,
    deliveredAt: d.deliveredAt ? d.deliveredAt.toISOString() : null,
    failedReason: d.failedReason,
    proofPath: d.proofPath,
    notes: d.notes,
    createdBy: d.createdBy,
    createdAt: d.createdAt.toISOString()
  }
}

export const homeDeliveryService = {
  /** Create a delivery — standalone or linked to an invoice (snapshots invoice no. + customer). */
  async create(input: HomeDeliveryInput): Promise<HomeDeliveryDTO> {
    const data = homeDeliveryInputSchema.parse(input)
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

    const row = await prisma.homeDelivery.create({
      data: {
        invoiceId: data.invoiceId ?? null,
        invoiceNumber,
        customerId,
        customerName,
        address: data.address,
        phone: data.phone,
        deliveryPerson: data.deliveryPerson,
        charge: round2(data.charge),
        notes: data.notes,
        status: 'PENDING',
        createdBy
      }
    })
    return toDTO(row)
  },

  /** Advance the delivery lifecycle. Stamps dispatchedAt/deliveredAt; FAILED requires a reason. */
  async updateStatus(id: string, input: DeliveryStatusInput): Promise<HomeDeliveryDTO> {
    const data = deliveryStatusInputSchema.parse(input)
    requireUserId()
    const prisma = getPrisma()
    const existing = await prisma.homeDelivery.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError('Delivery not found')
    if (data.status === 'FAILED' && !data.failedReason.trim()) {
      throw new ValidationError('Record the reason the delivery failed.')
    }

    const patch: Record<string, unknown> = { status: data.status }
    if (data.deliveryPerson.trim()) patch.deliveryPerson = data.deliveryPerson
    if (data.proofPath.trim()) patch.proofPath = data.proofPath
    if (data.status === 'DISPATCHED' && !existing.dispatchedAt) patch.dispatchedAt = new Date()
    if (data.status === 'DELIVERED') {
      if (!existing.dispatchedAt) patch.dispatchedAt = new Date()
      patch.deliveredAt = new Date()
      patch.failedReason = ''
    }
    if (data.status === 'FAILED') patch.failedReason = data.failedReason

    const row = await prisma.homeDelivery.update({ where: { id }, data: patch })
    return toDTO(row)
  },

  async list(query: HomeDeliveryQuery = {}): Promise<HomeDeliveryDTO[]> {
    const q = homeDeliveryQuerySchema.parse(query)
    const where: Record<string, unknown> = {}
    if (q.from && q.to) where.createdAt = dateRangeFromInput(q.from, q.to)
    if (q.status) where.status = q.status
    if (q.search && q.search.trim()) {
      const s = q.search.trim()
      where.OR = [
        { customerName: { contains: s } },
        { address: { contains: s } },
        { invoiceNumber: { contains: s } },
        { deliveryPerson: { contains: s } }
      ]
    }
    const rows = await getPrisma().homeDelivery.findMany({ where, orderBy: { createdAt: 'desc' } })
    return rows.map(toDTO)
  }
}
