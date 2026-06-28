import type { PurchaseDTO, PurchaseInput } from '@shared/dto'
import type { PurchaseStatus } from '@shared/enums'
import { getPrisma } from '../db/client'
import type { Tx } from '../db/client'
import { recomputeProductStock, writeAudit } from './stockCore'
import { purchaseInputSchema } from './validation'
import { requireAdmin } from './authService'
import { dateRangeFromInput } from '../lib/dateRange'
import { round2 } from '@shared/money'
import { ConflictError, InventoryError, NotFoundError } from '../lib/errors'
import { findUnreversibleLine, type ReversalLineContext } from '../lib/purchaseReversal'

type PurchaseWithRels = NonNullable<Awaited<ReturnType<typeof loadPurchase>>>

async function loadPurchase(id: string, c: Tx) {
  return c.purchase.findUnique({
    where: { id },
    include: { supplier: true, lineItems: { include: { product: true } } }
  })
}

function toPurchaseDTO(p: PurchaseWithRels): PurchaseDTO {
  return {
    id: p.id,
    supplierId: p.supplierId,
    supplierName: p.supplier.supplierName,
    date: p.date.toISOString(),
    referenceNo: p.referenceNo,
    totalAmount: p.totalAmount,
    notes: p.notes,
    status: p.status as PurchaseStatus,
    createdAt: p.createdAt.toISOString(),
    lineItems: p.lineItems.map((li) => ({
      id: li.id,
      productId: li.productId,
      productName: li.product.productName,
      batchId: li.batchId,
      batchNumber: li.batchNumber,
      quantity: li.quantity,
      purchasePrice: li.purchasePrice,
      expiryDate: li.expiryDate.toISOString(),
      manufacturingDate: li.manufacturingDate ? li.manufacturingDate.toISOString() : null,
      lineTotal: li.lineTotal
    }))
  }
}

export const purchaseService = {
  async list(range?: { from: string; to: string }): Promise<PurchaseDTO[]> {
    const prisma = getPrisma()
    const where: Record<string, unknown> = {}
    if (range) where.date = dateRangeFromInput(range.from, range.to)
    const rows = await prisma.purchase.findMany({
      where,
      orderBy: { date: 'desc' },
      include: { supplier: true, lineItems: { include: { product: true } } }
    })
    return rows.map(toPurchaseDTO)
  },

  async get(id: string): Promise<PurchaseDTO> {
    const prisma = getPrisma()
    const row = await prisma.purchase.findUnique({
      where: { id },
      include: { supplier: true, lineItems: { include: { product: true } } }
    })
    if (!row) throw new NotFoundError('Purchase not found')
    return toPurchaseDTO(row)
  },

  /** Atomic: create purchase + create/append batches + recompute stock + PURCHASE_ADDED audit. */
  async create(input: PurchaseInput): Promise<PurchaseDTO> {
    requireAdmin()
    const data = purchaseInputSchema.parse(input)
    const prisma = getPrisma()

    const id = await prisma.$transaction(async (tx) => {
      const supplier = await tx.supplier.findUnique({ where: { id: data.supplierId } })
      if (!supplier) throw new NotFoundError('Supplier not found')

      const purchase = await tx.purchase.create({
        data: {
          supplierId: data.supplierId,
          date: data.date ? new Date(data.date) : new Date(),
          referenceNo: data.referenceNo,
          notes: data.notes,
          status: 'ACTIVE'
        }
      })

      let total = 0

      for (const line of data.lineItems) {
        const product = await tx.product.findUnique({ where: { id: line.productId } })
        if (!product) throw new NotFoundError(`Product not found for a line item`)

        const expiry = new Date(line.expiryDate)
        const mfg = line.manufacturingDate ? new Date(line.manufacturingDate) : null

        // Create or append to the batch identified by (productId, batchNumber).
        const existing = await tx.batch.findUnique({
          where: { productId_batchNumber: { productId: line.productId, batchNumber: line.batchNumber } }
        })
        let batchId: string
        if (existing) {
          const updated = await tx.batch.update({
            where: { id: existing.id },
            data: { quantity: existing.quantity + line.quantity, purchasePrice: line.purchasePrice }
          })
          batchId = updated.id
        } else {
          const created = await tx.batch.create({
            data: {
              productId: line.productId,
              batchNumber: line.batchNumber,
              quantity: line.quantity,
              expiryDate: expiry,
              manufacturingDate: mfg,
              purchasePrice: line.purchasePrice
            }
          })
          batchId = created.id
        }

        const lineTotal = round2(line.quantity * line.purchasePrice)
        total = round2(total + lineTotal)

        await tx.purchaseLineItem.create({
          data: {
            purchaseId: purchase.id,
            productId: line.productId,
            batchId,
            batchNumber: line.batchNumber,
            quantity: line.quantity,
            purchasePrice: line.purchasePrice,
            expiryDate: expiry,
            manufacturingDate: mfg,
            lineTotal
          }
        })

        await recomputeProductStock(tx, line.productId)
        await writeAudit(tx, {
          productId: line.productId,
          batchId,
          action: 'PURCHASE_ADDED',
          quantityDelta: line.quantity,
          referenceId: purchase.id,
          referenceType: 'PURCHASE',
          note: `Batch ${line.batchNumber} +${line.quantity}`
        })
      }

      await tx.purchase.update({ where: { id: purchase.id }, data: { totalAmount: total } })
      return purchase.id
    })

    return this.get(id)
  },

  /** Reverse batch additions only if no batch would go negative; else block. Append audit. */
  async remove(id: string): Promise<true> {
    requireAdmin()
    const prisma = getPrisma()
    await prisma.$transaction(async (tx) => {
      const purchase = await tx.purchase.findUnique({
        where: { id },
        include: { lineItems: true }
      })
      if (!purchase) throw new NotFoundError('Purchase not found')
      if (purchase.status === 'DELETED') throw new ConflictError('Purchase already deleted')

      // Pre-check 1: reversing must not drive any batch negative (i.e. stock already sold).
      for (const line of purchase.lineItems) {
        if (!line.batchId) continue
        const batch = await tx.batch.findUnique({ where: { id: line.batchId } })
        if (!batch) continue
        if (batch.quantity - line.quantity < 0) {
          throw new InventoryError(
            `Cannot delete: batch ${line.batchNumber} only has ${batch.quantity} left but this purchase added ${line.quantity} (some already sold).`
          )
        }
      }

      // Pre-check 2 (H4): a shared lot with outbound movement after this purchase can't be
      // reversed provenance-safely — we can't prove which purchase's units were consumed.
      const contexts: ReversalLineContext[] = []
      for (const line of purchase.lineItems) {
        if (!line.batchId) continue
        const otherPurchaseLines = await tx.purchaseLineItem.count({
          where: { batchId: line.batchId, purchaseId: { not: purchase.id } }
        })
        const outboundAfter = await tx.inventoryAuditLog.count({
          where: {
            batchId: line.batchId,
            quantityDelta: { lt: 0 },
            action: { not: 'PURCHASE_DELETED' }, // exclude other reversals; count real outbound
            date: { gt: purchase.createdAt }
          }
        })
        contexts.push({
          batchNumber: line.batchNumber,
          sharedBatch: otherPurchaseLines > 0,
          outboundAfterPurchase: outboundAfter > 0
        })
      }
      const blocking = findUnreversibleLine(contexts)
      if (blocking) {
        throw new ConflictError(
          `Cannot delete: batch ${blocking.batchNumber} is a shared lot (fed by other purchases) with sales/returns after this purchase, so the exact units cannot be reversed safely. Adjust stock manually instead.`
        )
      }

      for (const line of purchase.lineItems) {
        if (line.batchId) {
          const batch = await tx.batch.findUnique({ where: { id: line.batchId } })
          if (batch) {
            await tx.batch.update({
              where: { id: batch.id },
              data: { quantity: batch.quantity - line.quantity }
            })
          }
          await recomputeProductStock(tx, line.productId)
          await writeAudit(tx, {
            productId: line.productId,
            batchId: line.batchId,
            action: 'PURCHASE_DELETED',
            quantityDelta: -line.quantity,
            referenceId: purchase.id,
            referenceType: 'PURCHASE',
            note: `Reverse batch ${line.batchNumber} -${line.quantity}`
          })
        }
      }

      await tx.purchase.update({ where: { id: purchase.id }, data: { status: 'DELETED' } })
    })
    return true
  }
}
