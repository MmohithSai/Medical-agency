/**
 * M2: pure invariant checker. Given snapshots of batches and products, return a list of every
 * violation found. The DB triggers prevent bad WRITES; this is the read-side audit that proves
 * the live data is consistent (used by the self-test and a future "Check integrity" admin action).
 * Pure so it is unit-testable without a database.
 */
export interface InvariantInput {
  batches: { id: string; productId: string; quantity: number }[]
  products: {
    id: string
    currentStock: number
    gstRatePercent: number
    mrp: number
    purchasePrice: number
    sellingPrice: number
  }[]
}

export function collectInvariantViolations(input: InvariantInput): string[] {
  const violations: string[] = []

  for (const b of input.batches) {
    if (b.quantity < 0) violations.push(`Batch ${b.id} has negative quantity ${b.quantity}`)
  }

  const sumByProduct = new Map<string, number>()
  for (const b of input.batches) {
    sumByProduct.set(b.productId, (sumByProduct.get(b.productId) ?? 0) + b.quantity)
  }

  for (const p of input.products) {
    const sum = sumByProduct.get(p.id) ?? 0
    if (sum !== p.currentStock) {
      violations.push(`Product ${p.id} currentStock ${p.currentStock} != SUM(batches) ${sum}`)
    }
    if (p.gstRatePercent < 0 || p.gstRatePercent > 100) {
      violations.push(`Product ${p.id} gstRatePercent ${p.gstRatePercent} out of range`)
    }
    for (const [field, val] of [
      ['mrp', p.mrp],
      ['purchasePrice', p.purchasePrice],
      ['sellingPrice', p.sellingPrice]
    ] as const) {
      if (val < 0) violations.push(`Product ${p.id} ${field} is negative (${val})`)
    }
  }

  return violations
}
