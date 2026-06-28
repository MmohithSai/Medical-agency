import { describe, it, expect } from 'vitest'
import {
  deriveStateCodeFromGstin,
  resolveCustomerStateCode,
  resolveJurisdiction,
  computeLineTax
} from '../electron/services/gst'

// M1: jurisdiction must be resolved safely, never silently defaulting a registered
// inter-state buyer to intra-state (which would split tax as CGST/SGST instead of IGST).
describe('deriveStateCodeFromGstin', () => {
  it('returns the first two digits of a valid 15-char GSTIN', () => {
    expect(deriveStateCodeFromGstin('27ABCDE1234F1Z5')).toBe('27')
    expect(deriveStateCodeFromGstin('09ABCDE1234F1Z5')).toBe('09')
  })
  it('returns empty for malformed/blank GSTINs', () => {
    expect(deriveStateCodeFromGstin('')).toBe('')
    expect(deriveStateCodeFromGstin('not-a-gstin')).toBe('')
    expect(deriveStateCodeFromGstin('27ABC')).toBe('')
  })
})

describe('resolveCustomerStateCode', () => {
  it('prefers an explicit state code', () => {
    expect(resolveCustomerStateCode('29', '27ABCDE1234F1Z5')).toBe('29')
  })
  it('falls back to the GSTIN-derived state', () => {
    expect(resolveCustomerStateCode('', '27ABCDE1234F1Z5')).toBe('27')
  })
  it('returns empty when neither is available', () => {
    expect(resolveCustomerStateCode('', '')).toBe('')
  })
})

describe('resolveJurisdiction', () => {
  it('blocks when the agency state code is not configured', () => {
    expect(() => resolveJurisdiction('', '27', '')).toThrow(/agency state/i)
  })

  it('blocks a registered customer (has GSTIN) with no resolvable state', () => {
    // GSTIN present but malformed -> cannot derive, no explicit state -> must block, not guess.
    expect(() => resolveJurisdiction('27', '', 'BADGSTIN')).toThrow(/customer/i)
  })

  it('derives inter-state from a registered customer GSTIN (different state)', () => {
    const j = resolveJurisdiction('27', '', '09ABCDE1234F1Z5')
    expect(j.isInterState).toBe(true)
    expect(j.customerStateCode).toBe('09')
  })

  it('is intra-state for a same-state registered customer', () => {
    expect(resolveJurisdiction('27', '', '27ABCDE1234F1Z5').isInterState).toBe(false)
  })

  it('treats an unregistered walk-in (no GSTIN, no state) as intra-state', () => {
    expect(resolveJurisdiction('27', '', '').isInterState).toBe(false)
  })
})

describe('computeLineTax follows the resolved jurisdiction', () => {
  it('splits CGST/SGST intra-state and uses IGST inter-state', () => {
    const intra = computeLineTax(1000, 12, false)
    expect(intra.cgst + intra.sgst).toBeCloseTo(120)
    expect(intra.igst).toBe(0)
    const inter = computeLineTax(1000, 12, true)
    expect(inter.igst).toBeCloseTo(120)
    expect(inter.cgst + inter.sgst).toBe(0)
  })
})
