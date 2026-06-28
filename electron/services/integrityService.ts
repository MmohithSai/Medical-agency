import { getPrisma } from '../db/client'
import { collectInvariantViolations } from '../lib/invariants'

/**
 * M2: read-side integrity check. Loads batches + products and reports any invariant violation
 * (negative stock/money, out-of-range GST rate, currentStock drift from SUM(batches)). The DB
 * triggers stop bad writes; this proves the live state is clean. Used by the self-test and
 * available as an admin "Check integrity" action.
 */
export const integrityService = {
  async verifyInvariants(): Promise<{ ok: boolean; violations: string[] }> {
    const prisma = getPrisma()
    const [batches, products] = await Promise.all([
      prisma.batch.findMany({ select: { id: true, productId: true, quantity: true } }),
      prisma.product.findMany({
        select: {
          id: true,
          currentStock: true,
          gstRatePercent: true,
          mrp: true,
          purchasePrice: true,
          sellingPrice: true
        }
      })
    ])
    const violations = collectInvariantViolations({ batches, products })
    return { ok: violations.length === 0, violations }
  }
}
