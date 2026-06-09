import type { Tx } from '../db/client'
import { getPrisma } from '../db/client'
import type { AuditAction } from '@shared/enums'

/**
 * THE core invariant helper. Recomputes Product.currentStock from the SUM of that product's
 * batch quantities. This is the ONLY sanctioned way to change currentStock — never apply a
 * delta directly. Always call this AFTER mutating batches and BEFORE/with writing the audit
 * entry, inside the same transaction.
 */
export async function recomputeProductStock(tx: Tx, productId: string): Promise<number> {
  const agg = await tx.batch.aggregate({
    where: { productId },
    _sum: { quantity: true }
  })
  const total = agg._sum.quantity ?? 0
  await tx.product.update({
    where: { id: productId },
    data: { currentStock: total }
  })
  return total
}

export interface AuditEntry {
  productId: string
  batchId?: string | null
  action: AuditAction
  quantityDelta: number
  referenceId?: string
  referenceType?: string
  note?: string
}

/** Append an immutable audit row. Never updated or deleted afterwards. */
export async function writeAudit(tx: Tx, entry: AuditEntry): Promise<void> {
  await tx.inventoryAuditLog.create({
    data: {
      productId: entry.productId,
      batchId: entry.batchId ?? null,
      action: entry.action,
      quantityDelta: entry.quantityDelta,
      referenceId: entry.referenceId ?? '',
      referenceType: entry.referenceType ?? '',
      note: entry.note ?? ''
    }
  })
}

/**
 * Drift self-heal: recompute EVERY product's currentStock from its batch sum.
 * Runs on startup and as a manual "Recalculate stock" action. Writes a RECONCILE audit
 * entry only for products whose cache was actually wrong.
 */
export async function reconcileStock(): Promise<{ updated: number }> {
  const prisma = getPrisma()
  return prisma.$transaction(async (tx) => {
    const products = await tx.product.findMany({ select: { id: true, currentStock: true } })
    let updated = 0
    for (const p of products) {
      const agg = await tx.batch.aggregate({
        where: { productId: p.id },
        _sum: { quantity: true }
      })
      const total = agg._sum.quantity ?? 0
      if (total !== p.currentStock) {
        await tx.product.update({ where: { id: p.id }, data: { currentStock: total } })
        await writeAudit(tx, {
          productId: p.id,
          action: 'RECONCILE',
          quantityDelta: total - p.currentStock,
          referenceType: 'MANUAL',
          note: `reconcile: cache ${p.currentStock} -> ${total}`
        })
        updated++
      }
    }
    return { updated }
  })
}
