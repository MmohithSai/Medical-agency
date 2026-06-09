import type {
  BatchHistoryRow,
  BatchHistoryQuery,
  BatchMovement,
  BatchMovementType,
  BatchTimeline
} from '@shared/dto'
import type { UnitType, AuditAction } from '@shared/enums'
import { getPrisma } from '../db/client'
import { requireAdmin } from './authService'
import { dateRangeFromInput } from '../lib/dateRange'
import { NotFoundError } from '../lib/errors'

const ACTION_TO_TYPE: Record<AuditAction, BatchMovementType> = {
  PURCHASE_ADDED: 'PURCHASE',
  SALE_CREATED: 'SALE',
  SALE_CANCELLED: 'SALE_CANCELLED',
  EXPIRY_RETURN: 'EXPIRY_RETURN',
  DAMAGE_WRITEOFF: 'DAMAGE_WRITEOFF',
  PURCHASE_DELETED: 'PURCHASE_DELETED',
  MANUAL_ADJUSTMENT: 'ADJUSTMENT',
  RECONCILE: 'RECONCILE'
}

type BatchRow = Awaited<ReturnType<typeof loadBatches>>[number]

async function loadBatches(where: Record<string, unknown>) {
  return getPrisma().batch.findMany({
    where,
    orderBy: [{ expiryDate: 'asc' }],
    include: { product: true }
  })
}

/** Build the history row, given a batch + its audit aggregates. */
function toHistoryRow(b: BatchRow, initialQuantity: number, purchaseDate: Date | null): BatchHistoryRow {
  return {
    batchId: b.id,
    productId: b.productId,
    productCode: b.product.productCode,
    productName: b.product.productName,
    unitType: b.product.unitType as UnitType,
    batchNumber: b.batchNumber,
    purchaseDate: purchaseDate ? purchaseDate.toISOString() : b.createdAt.toISOString(),
    expiryDate: b.expiryDate.toISOString(),
    initialQuantity,
    currentQuantity: b.quantity,
    expired: b.expiryDate.getTime() < Date.now()
  }
}

export const batchHistoryService = {
  /** Batches with their initial (total received) and current quantities, for tracing inventory. */
  async history(query: BatchHistoryQuery = {}): Promise<BatchHistoryRow[]> {
    requireAdmin()
    const prisma = getPrisma()

    const where: Record<string, unknown> = {}
    if (query.productId) where.productId = query.productId
    if (query.from && query.to) where.createdAt = dateRangeFromInput(query.from, query.to)
    if (query.search) {
      where.OR = [
        { batchNumber: { contains: query.search } },
        { product: { productName: { contains: query.search } } },
        { product: { productCode: { contains: query.search } } }
      ]
    }

    const batches = await loadBatches(where)
    if (batches.length === 0) return []

    // Aggregate "received" (PURCHASE_ADDED) and earliest movement date per batch, in one query.
    const ids = batches.map((b) => b.id)
    const audits = await prisma.inventoryAuditLog.findMany({
      where: { batchId: { in: ids } },
      orderBy: { date: 'asc' },
      select: { batchId: true, action: true, quantityDelta: true, date: true }
    })

    const received = new Map<string, number>()
    const earliest = new Map<string, Date>()
    for (const a of audits) {
      if (!a.batchId) continue
      if (a.action === 'PURCHASE_ADDED') {
        received.set(a.batchId, (received.get(a.batchId) ?? 0) + a.quantityDelta)
      }
      if (!earliest.has(a.batchId)) earliest.set(a.batchId, a.date)
    }

    return batches.map((b) =>
      toHistoryRow(b, received.get(b.id) ?? b.quantity, earliest.get(b.id) ?? null)
    )
  },

  /** A single batch with its chronological movement timeline (from the append-only audit log). */
  async timeline(batchId: string): Promise<BatchTimeline> {
    requireAdmin()
    const prisma = getPrisma()
    const batch = await prisma.batch.findUnique({ where: { id: batchId }, include: { product: true } })
    if (!batch) throw new NotFoundError('Batch not found')

    const audits = await prisma.inventoryAuditLog.findMany({
      where: { batchId },
      orderBy: { date: 'asc' }
    })

    let received = 0
    let earliest: Date | null = null
    const movements: BatchMovement[] = audits.map((a) => {
      if (a.action === 'PURCHASE_ADDED') received += a.quantityDelta
      if (!earliest) earliest = a.date
      return {
        id: a.id,
        date: a.date.toISOString(),
        type: ACTION_TO_TYPE[a.action as AuditAction] ?? 'ADJUSTMENT',
        quantityDelta: a.quantityDelta,
        referenceType: a.referenceType,
        referenceId: a.referenceId,
        note: a.note
      }
    })

    return {
      batch: toHistoryRow(batch, received || batch.quantity, earliest),
      movements
    }
  }
}
