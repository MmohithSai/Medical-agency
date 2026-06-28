/**
 * H4: reversing a purchase subtracts the purchased units back out of the batch. That is only
 * provenance-correct when we can prove the exact units are still in stock. For a batch fed by a
 * single purchase, the remaining units are unambiguously from that purchase, so the aggregate
 * non-negative check is sufficient. But when several purchases append to the same
 * (productId, batchNumber) lot AND an outbound movement (sale / expiry-return / damage) happened
 * after this purchase, we can no longer prove which purchase's units were consumed — so reversal
 * must be blocked rather than silently mutating aggregate stock.
 *
 * Pure + data-driven so the rule is unit-testable without a DB.
 */
export interface ReversalLineContext {
  batchNumber: string
  /** The batch received quantity from at least one OTHER purchase (a shared lot). */
  sharedBatch: boolean
  /** A sale / expiry-return / damage write-off on this batch occurred after this purchase. */
  outboundAfterPurchase: boolean
}

/** Returns the first line that cannot be reversed provenance-safely, or null if all are safe. */
export function findUnreversibleLine(lines: ReversalLineContext[]): ReversalLineContext | null {
  return lines.find((l) => l.sharedBatch && l.outboundAfterPurchase) ?? null
}
