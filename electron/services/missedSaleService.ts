import type {
  MissedSaleDTO,
  MissedSaleInput,
  MissedSaleStatusInput,
  MissedSaleQuery,
  MissedSaleReport,
  MissedSaleReportRow
} from '@shared/dto'
import type { MissedSaleReason, MissedSaleStatus } from '@shared/enums'
import type { MissedSale } from '../../src/generated/prisma/client'
import { getPrisma } from '../db/client'
import { requireUserId } from './authService'
import { dateRangeFromInput } from '../lib/dateRange'
import { missedSaleInputSchema, missedSaleStatusInputSchema, missedSaleQuerySchema } from './validation'
import { NotFoundError } from '../lib/errors'

function toDTO(m: MissedSale): MissedSaleDTO {
  return {
    id: m.id,
    date: m.date.toISOString(),
    productText: m.productText,
    strength: m.strength,
    quantity: m.quantity,
    productId: m.productId,
    customerName: m.customerName,
    customerId: m.customerId,
    reason: m.reason as MissedSaleReason,
    status: m.status as MissedSaleStatus,
    notes: m.notes,
    createdBy: m.createdBy,
    createdAt: m.createdAt.toISOString()
  }
}

export const missedSaleService = {
  async create(input: MissedSaleInput): Promise<MissedSaleDTO> {
    const data = missedSaleInputSchema.parse(input)
    const createdBy = requireUserId()
    const row = await getPrisma().missedSale.create({
      data: {
        date: data.date ? new Date(data.date) : new Date(),
        productText: data.productText,
        strength: data.strength,
        quantity: data.quantity,
        productId: data.productId ?? null,
        customerName: data.customerName,
        customerId: data.customerId ?? null,
        reason: data.reason,
        status: 'OPEN',
        notes: data.notes,
        createdBy
      }
    })
    return toDTO(row)
  },

  /** Follow-up state: OPEN → ORDERED (purchase suggested) → FULFILLED, or DROPPED. */
  async setStatus(id: string, input: MissedSaleStatusInput): Promise<MissedSaleDTO> {
    const data = missedSaleStatusInputSchema.parse(input)
    requireUserId()
    const existing = await getPrisma().missedSale.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError('Missed sale not found')
    const row = await getPrisma().missedSale.update({ where: { id }, data: { status: data.status } })
    return toDTO(row)
  },

  async list(query: MissedSaleQuery = {}): Promise<MissedSaleDTO[]> {
    const q = missedSaleQuerySchema.parse(query)
    const where: Record<string, unknown> = {}
    if (q.from && q.to) where.date = dateRangeFromInput(q.from, q.to)
    if (q.reason) where.reason = q.reason
    if (q.status) where.status = q.status
    if (q.search && q.search.trim()) {
      const s = q.search.trim()
      where.OR = [
        { productText: { contains: s } },
        { strength: { contains: s } },
        { customerName: { contains: s } }
      ]
    }
    const rows = await getPrisma().missedSale.findMany({ where, orderBy: { date: 'desc' } })
    return rows.map(toDTO)
  },

  /** Most-missed report: groups by product (+ strength), ranked by occurrences then units. */
  async report(range?: { from: string; to: string }): Promise<MissedSaleReport> {
    const where: Record<string, unknown> = {}
    if (range?.from && range?.to) where.date = dateRangeFromInput(range.from, range.to)
    const rows = await getPrisma().missedSale.findMany({ where })

    const byKey = new Map<string, MissedSaleReportRow>()
    let totalOccurrences = 0
    let totalUnitsMissed = 0
    let openCount = 0
    for (const r of rows) {
      const productText = r.productText.trim()
      const strength = r.strength.trim()
      const productKey = `${productText.toLowerCase()}|${strength.toLowerCase()}`
      const row = byKey.get(productKey) ?? { productKey, productText, strength, occurrences: 0, unitsMissed: 0, productId: r.productId }
      row.occurrences += 1
      row.unitsMissed += r.quantity
      if (!row.productId && r.productId) row.productId = r.productId
      byKey.set(productKey, row)
      totalOccurrences += 1
      totalUnitsMissed += r.quantity
      if (r.status === 'OPEN') openCount += 1
    }

    const sorted = [...byKey.values()].sort((a, b) => b.occurrences - a.occurrences || b.unitsMissed - a.unitsMissed)
    return { rows: sorted, totalOccurrences, totalUnitsMissed, openCount }
  }
}
