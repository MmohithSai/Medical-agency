// Pure FEFO allocation — no DB, fully unit-testable.

export interface AllocatableBatch {
  id: string
  batchNumber: string
  expiryDate: Date
  quantity: number
}

export interface Allocation {
  batchId: string
  batchNumber: string
  expiry: Date
  qty: number
}

/**
 * Allocate `qty` across batches, earliest-expiry first. Caller must pass batches already
 * filtered (non-expired, quantity > 0) and sorted by expiry asc. Returns the per-batch
 * allocations and any `shortfall` (requested minus allocatable) so the caller can reject.
 */
export function allocateFefo(batches: AllocatableBatch[], qty: number): {
  allocations: Allocation[]
  shortfall: number
} {
  const allocations: Allocation[] = []
  let remaining = qty
  for (const b of batches) {
    if (remaining <= 0) break
    if (b.quantity <= 0) continue
    const take = Math.min(remaining, b.quantity)
    allocations.push({ batchId: b.id, batchNumber: b.batchNumber, expiry: b.expiryDate, qty: take })
    remaining -= take
  }
  return { allocations, shortfall: Math.max(0, remaining) }
}
