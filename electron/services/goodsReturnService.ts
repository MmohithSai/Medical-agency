import type {
  GoodsReturnDTO,
  GoodsReturnInput,
  CreditNoteInput,
  GoodsReturnQuery,
  GoodsReturnReport,
  GoodsReturnReportRow
} from '@shared/dto'
import type { GoodsReturnType, CreditNoteStatus } from '@shared/enums'
import type { GoodsReturn } from '../../src/generated/prisma/client'
import { getPrisma } from '../db/client'
import { recomputeProductStock, writeAudit } from './stockCore'
import { requireUserId, requireAdmin } from './authService'
import { dateRangeFromInput } from '../lib/dateRange'
import { goodsReturnInputSchema, creditNoteInputSchema, goodsReturnQuerySchema } from './validation'
import { round2 } from '@shared/money'
import { InventoryError, NotFoundError } from '../lib/errors'

function toDTO(g: GoodsReturn, supplierName: string): GoodsReturnDTO {
  return {
    id: g.id,
    type: g.type as GoodsReturnType,
    supplierId: g.supplierId,
    supplierName,
    batchId: g.batchId,
    productId: g.productId,
    productNameSnapshot: g.productNameSnapshot,
    batchNumber: g.batchNumber,
    quantity: g.quantity,
    expirySnapshot: g.expirySnapshot.toISOString(),
    reason: g.reason,
    actionTaken: g.actionTaken,
    costValue: g.costValue,
    creditNoteRef: g.creditNoteRef,
    creditNoteDate: g.creditNoteDate ? g.creditNoteDate.toISOString() : null,
    creditNoteAmount: g.creditNoteAmount,
    itcReversedAmount: g.itcReversedAmount,
    creditNoteStatus: g.creditNoteStatus as CreditNoteStatus,
    createdBy: g.createdBy,
    createdAt: g.createdAt.toISOString()
  }
}

async function supplierNames(ids: (string | null)[]): Promise<Map<string, string>> {
  const real = [...new Set(ids.filter((x): x is string => !!x))]
  if (real.length === 0) return new Map()
  const rows = await getPrisma().supplier.findMany({ where: { id: { in: real } }, select: { id: true, supplierName: true } })
  return new Map(rows.map((r) => [r.id, r.supplierName]))
}

export const goodsReturnService = {
  /**
   * Remove a quantity from a batch as an expiry return / disposal / write-off.
   * One transaction: deduct batch -> recompute currentStock -> EXPIRY_RETURN audit -> GoodsReturn row.
   * Never negative; never hard-delete the batch.
   */
  async create(input: GoodsReturnInput): Promise<GoodsReturnDTO> {
    requireAdmin()
    const data = goodsReturnInputSchema.parse(input)
    const createdBy = requireUserId()
    const prisma = getPrisma()

    const id = await prisma.$transaction(async (tx) => {
      const batch = await tx.batch.findUnique({ where: { id: data.batchId }, include: { product: true } })
      if (!batch) throw new NotFoundError('Batch not found')
      if (data.quantity > batch.quantity) {
        throw new InventoryError(`Cannot remove ${data.quantity}; batch ${batch.batchNumber} only has ${batch.quantity}.`)
      }
      if (data.type === 'RETURN_TO_SUPPLIER' && !data.supplierId) {
        throw new InventoryError('Select the supplier to return the stock to.')
      }

      // mutate batch -> recompute -> audit (the inventory invariant order)
      await tx.batch.update({ where: { id: batch.id }, data: { quantity: batch.quantity - data.quantity } })
      await recomputeProductStock(tx, batch.productId)

      const costValue = round2(data.quantity * batch.purchasePrice)
      const gr = await tx.goodsReturn.create({
        data: {
          type: data.type,
          supplierId: data.supplierId ?? null,
          batchId: batch.id,
          productId: batch.productId,
          productNameSnapshot: batch.product.productName,
          batchNumber: batch.batchNumber,
          quantity: data.quantity,
          expirySnapshot: batch.expiryDate,
          reason: data.reason,
          actionTaken: data.actionTaken,
          costValue,
          // Supplier returns expect a credit note; disposals/write-offs do not.
          creditNoteStatus: data.type === 'RETURN_TO_SUPPLIER' ? 'AWAITING' : 'NONE',
          createdBy
        }
      })

      await writeAudit(tx, {
        productId: batch.productId,
        batchId: batch.id,
        action: 'EXPIRY_RETURN',
        quantityDelta: -data.quantity,
        referenceId: gr.id,
        referenceType: 'GOODS_RETURN',
        note: `${data.type} batch ${batch.batchNumber} -${data.quantity}`
      })

      return gr.id
    })

    return this.get(id)
  },

  /** Attach/record the supplier credit note. Updates only credit-note fields (stock stays immutable). */
  async attachCreditNote(id: string, input: CreditNoteInput): Promise<GoodsReturnDTO> {
    requireAdmin()
    const data = creditNoteInputSchema.parse(input)
    const prisma = getPrisma()
    const existing = await prisma.goodsReturn.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError('Goods-return entry not found')
    if (existing.type !== 'RETURN_TO_SUPPLIER') {
      throw new InventoryError('Credit notes apply only to supplier returns.')
    }
    await prisma.goodsReturn.update({
      where: { id },
      data: {
        creditNoteRef: data.creditNoteRef,
        creditNoteDate: new Date(data.creditNoteDate),
        creditNoteAmount: round2(data.creditNoteAmount),
        itcReversedAmount: data.itcReversedAmount == null ? null : round2(data.itcReversedAmount),
        creditNoteStatus: 'RECEIVED'
      }
    })
    return this.get(id)
  },

  async get(id: string): Promise<GoodsReturnDTO> {
    const g = await getPrisma().goodsReturn.findUnique({ where: { id } })
    if (!g) throw new NotFoundError('Goods-return entry not found')
    const names = await supplierNames([g.supplierId])
    return toDTO(g, g.supplierId ? names.get(g.supplierId) ?? '' : '')
  },

  async list(query: GoodsReturnQuery = {}): Promise<GoodsReturnDTO[]> {
    const q = goodsReturnQuerySchema.parse(query)
    const where: Record<string, unknown> = {}
    if (q.from && q.to) where.createdAt = dateRangeFromInput(q.from, q.to)
    if (q.type) where.type = q.type
    if (q.creditNoteStatus) where.creditNoteStatus = q.creditNoteStatus
    const rows = await getPrisma().goodsReturn.findMany({ where, orderBy: { createdAt: 'desc' } })
    const names = await supplierNames(rows.map((r) => r.supplierId))
    return rows.map((r) => toDTO(r, r.supplierId ? names.get(r.supplierId) ?? '' : ''))
  },

  /** Expired/returned value by month, recovered via credit note, and net loss. */
  async report(range?: { from: string; to: string }): Promise<GoodsReturnReport> {
    const where: Record<string, unknown> = {}
    if (range?.from && range?.to) where.createdAt = dateRangeFromInput(range.from, range.to)
    const rows = await getPrisma().goodsReturn.findMany({ where, orderBy: { createdAt: 'asc' } })

    const byMonth = new Map<string, GoodsReturnReportRow>()
    let totalLost = 0
    let totalRecovered = 0
    let pendingCreditNotes = 0
    for (const r of rows) {
      const month = r.createdAt.toISOString().slice(0, 7)
      const row = byMonth.get(month) ?? { month, lostValue: 0, recoveredValue: 0, netLoss: 0 }
      row.lostValue = round2(row.lostValue + r.costValue)
      const recovered = r.creditNoteStatus === 'RECEIVED' ? r.creditNoteAmount ?? 0 : 0
      row.recoveredValue = round2(row.recoveredValue + recovered)
      row.netLoss = round2(row.lostValue - row.recoveredValue)
      byMonth.set(month, row)
      totalLost = round2(totalLost + r.costValue)
      totalRecovered = round2(totalRecovered + recovered)
      if (r.creditNoteStatus === 'AWAITING') pendingCreditNotes++
    }

    return {
      rows: [...byMonth.values()],
      totalLost,
      totalRecovered,
      totalNetLoss: round2(totalLost - totalRecovered),
      pendingCreditNotes
    }
  }
}
