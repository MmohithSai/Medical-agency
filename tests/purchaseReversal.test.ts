import { describe, it, expect } from 'vitest'
import { findUnreversibleLine, type ReversalLineContext } from '../electron/lib/purchaseReversal'

// H4: a shared lot with outbound movement after the purchase cannot be reversed provenance-safely.
const line = (over: Partial<ReversalLineContext>): ReversalLineContext => ({
  batchNumber: 'B1',
  sharedBatch: false,
  outboundAfterPurchase: false,
  ...over
})

describe('findUnreversibleLine', () => {
  it('allows reversal of a single-purchase batch (no shared lot)', () => {
    expect(findUnreversibleLine([line({ sharedBatch: false, outboundAfterPurchase: true })])).toBeNull()
  })

  it('allows reversal of a shared lot with no outbound movement after the purchase', () => {
    expect(findUnreversibleLine([line({ sharedBatch: true, outboundAfterPurchase: false })])).toBeNull()
  })

  it('blocks reversal of a shared lot with outbound movement after the purchase', () => {
    const blocking = findUnreversibleLine([line({ batchNumber: 'SHARED', sharedBatch: true, outboundAfterPurchase: true })])
    expect(blocking?.batchNumber).toBe('SHARED')
  })

  it('returns the first offending line across many', () => {
    const blocking = findUnreversibleLine([
      line({ batchNumber: 'A' }),
      line({ batchNumber: 'B', sharedBatch: true, outboundAfterPurchase: true }),
      line({ batchNumber: 'C', sharedBatch: true, outboundAfterPurchase: true })
    ])
    expect(blocking?.batchNumber).toBe('B')
  })

  it('allows reversal when every line is safe', () => {
    expect(findUnreversibleLine([line({ batchNumber: 'A' }), line({ batchNumber: 'B' })])).toBeNull()
  })
})
