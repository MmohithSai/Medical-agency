import { describe, it, expect } from 'vitest'
import { collectInvariantViolations } from '../electron/lib/invariants'

// M2: the pure invariant checker (the DB-trigger enforcement is exercised in the in-Electron
// self-test, which runs against a real disposable SQLite DB).
describe('collectInvariantViolations', () => {
  it('reports no violations for consistent data', () => {
    const v = collectInvariantViolations({
      batches: [
        { id: 'b1', productId: 'p1', quantity: 10 },
        { id: 'b2', productId: 'p1', quantity: 5 }
      ],
      products: [{ id: 'p1', currentStock: 15, gstRatePercent: 12, mrp: 100, purchasePrice: 50, sellingPrice: 80 }]
    })
    expect(v).toEqual([])
  })

  it('flags a negative batch quantity', () => {
    const v = collectInvariantViolations({
      batches: [{ id: 'b1', productId: 'p1', quantity: -3 }],
      products: [{ id: 'p1', currentStock: -3, gstRatePercent: 12, mrp: 0, purchasePrice: 0, sellingPrice: 0 }]
    })
    expect(v.some((m) => m.includes('negative quantity'))).toBe(true)
  })

  it('flags currentStock drift from SUM(batches)', () => {
    const v = collectInvariantViolations({
      batches: [{ id: 'b1', productId: 'p1', quantity: 10 }],
      products: [{ id: 'p1', currentStock: 7, gstRatePercent: 12, mrp: 0, purchasePrice: 0, sellingPrice: 0 }]
    })
    expect(v.some((m) => m.includes('currentStock 7 != SUM(batches) 10'))).toBe(true)
  })

  it('flags an out-of-range GST rate and negative money', () => {
    const v = collectInvariantViolations({
      batches: [],
      products: [{ id: 'p1', currentStock: 0, gstRatePercent: 150, mrp: -1, purchasePrice: 0, sellingPrice: 0 }]
    })
    expect(v.some((m) => m.includes('gstRatePercent'))).toBe(true)
    expect(v.some((m) => m.includes('mrp is negative'))).toBe(true)
  })
})
