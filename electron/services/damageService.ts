import type {
  DamageEntryDTO,
  DamageEntryInput,
  DamageQuery,
  DamageReport,
  DamageReportRow
} from '@shared/dto'
import type { DamageReason } from '@shared/enums'
import type { DamageEntry } from '../../src/generated/prisma/client'
import { getPrisma } from '../db/client'
import { recomputeProductStock, writeAudit } from './stockCore'
import { requireUserId, requireAdmin } from './authService'
import { dateRangeFromInput } from '../lib/dateRange'
import { damageEntryInputSchema, damageQuerySchema } from './validation'
import { round2 } from '@shared/money'
import { InventoryError, NotFoundError } from '../lib/errors'

function toDTO(d: DamageEntry): DamageEntryDTO {
  return {
    id: d.id,
    batchId: d.batchId,
    productId: d.productId,
    productNameSnapshot: d.productNameSnapshot,
    batchNumber: d.batchNumber,
    quantity: d.quantity,
    expirySnapshot: d.expirySnapshot.toISOString(),
    reason: d.reason as DamageReason,
    notes: d.notes,
    costValue: d.costValue,
    photoPath: d.photoPath,
    createdBy: d.createdBy,
    createdAt: d.createdAt.toISOString()
  }
}

export const damageService = {
  /**
   * Write off a damaged quantity from a batch.
   * One transaction: deduct batch -> recompute currentStock -> DAMAGE_WRITEOFF audit -> DamageEntry row.
   * Never negative; never hard-delete the batch. Append-only register.
   */
  async create(input: DamageEntryInput): Promise<DamageEntryDTO> {
    requireAdmin()
    const data = damageEntryInputSchema.parse(input)
    const createdBy = requireUserId()
    const prisma = getPrisma()

    const id = await prisma.$transaction(async (tx) => {
      const batch = await tx.batch.findUnique({ where: { id: data.batchId }, include: { product: true } })
      if (!batch) throw new NotFoundError('Batch not found')
      if (data.quantity > batch.quantity) {
        throw new InventoryError(`Cannot write off ${data.quantity}; batch ${batch.batchNumber} only has ${batch.quantity}.`)
      }

      // mutate batch -> recompute -> audit (the inventory invariant order)
      await tx.batch.update({ where: { id: batch.id }, data: { quantity: batch.quantity - data.quantity } })
      await recomputeProductStock(tx, batch.productId)

      const costValue = round2(data.quantity * batch.purchasePrice)
      const entry = await tx.damageEntry.create({
        data: {
          batchId: batch.id,
          productId: batch.productId,
          productNameSnapshot: batch.product.productName,
          batchNumber: batch.batchNumber,
          quantity: data.quantity,
          expirySnapshot: batch.expiryDate,
          reason: data.reason,
          notes: data.notes,
          costValue,
          photoPath: data.photoPath,
          createdBy
        }
      })

      await writeAudit(tx, {
        productId: batch.productId,
        batchId: batch.id,
        action: 'DAMAGE_WRITEOFF',
        quantityDelta: -data.quantity,
        referenceId: entry.id,
        referenceType: 'DAMAGE',
        note: `${data.reason} batch ${batch.batchNumber} -${data.quantity}`
      })

      return entry.id
    })

    return this.get(id)
  },

  async get(id: string): Promise<DamageEntryDTO> {
    const d = await getPrisma().damageEntry.findUnique({ where: { id } })
    if (!d) throw new NotFoundError('Damage entry not found')
    return toDTO(d)
  },

  async list(query: DamageQuery = {}): Promise<DamageEntryDTO[]> {
    const q = damageQuerySchema.parse(query)
    const where: Record<string, unknown> = {}
    if (q.from && q.to) where.createdAt = dateRangeFromInput(q.from, q.to)
    if (q.reason) where.reason = q.reason
    const rows = await getPrisma().damageEntry.findMany({ where, orderBy: { createdAt: 'desc' } })
    return rows.map(toDTO)
  },

  /** Shrinkage value (cost of damaged stock) by month, with totals. */
  async report(range?: { from: string; to: string }): Promise<DamageReport> {
    const where: Record<string, unknown> = {}
    if (range?.from && range?.to) where.createdAt = dateRangeFromInput(range.from, range.to)
    const rows = await getPrisma().damageEntry.findMany({ where, orderBy: { createdAt: 'asc' } })

    const byMonth = new Map<string, DamageReportRow>()
    let totalEntries = 0
    let totalUnitsLost = 0
    let totalShrinkageValue = 0
    for (const r of rows) {
      const month = r.createdAt.toISOString().slice(0, 7)
      const row = byMonth.get(month) ?? { month, entries: 0, unitsLost: 0, shrinkageValue: 0 }
      row.entries += 1
      row.unitsLost += r.quantity
      row.shrinkageValue = round2(row.shrinkageValue + r.costValue)
      byMonth.set(month, row)
      totalEntries += 1
      totalUnitsLost += r.quantity
      totalShrinkageValue = round2(totalShrinkageValue + r.costValue)
    }

    return {
      rows: [...byMonth.values()],
      totalEntries,
      totalUnitsLost,
      totalShrinkageValue
    }
  }
}
