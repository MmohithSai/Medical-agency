import { describe, it, expect } from 'vitest'
import { computeLineTax, isInterState } from '../electron/services/gst'
import { allocateFefo, type AllocatableBatch } from '../electron/services/fefo'
import { round2, amountInWords } from '@shared/money'

describe('GST per-line tax', () => {
  it('splits intra-state tax into CGST + SGST that sum exactly to lineTax', () => {
    const t = computeLineTax(100, 12, false)
    expect(t.lineTax).toBe(12)
    expect(t.cgst).toBe(6)
    expect(t.sgst).toBe(6)
    expect(t.igst).toBe(0)
    expect(round2(t.cgst + t.sgst)).toBe(t.lineTax)
    expect(t.lineTotal).toBe(112)
  })

  it('puts the rounding remainder on SGST so CGST+SGST === lineTax', () => {
    // 5% of 99.90 = 4.995 -> 5.00 ; half = 2.50 each (clean), check an odd case
    const t = computeLineTax(33.33, 18, false)
    expect(round2(t.cgst + t.sgst)).toBe(t.lineTax)
  })

  it('charges a single IGST inter-state', () => {
    const t = computeLineTax(100, 18, true)
    expect(t.igst).toBe(18)
    expect(t.cgst).toBe(0)
    expect(t.sgst).toBe(0)
    expect(t.lineTotal).toBe(118)
  })

  it('derives intra/inter-state from state codes', () => {
    expect(isInterState('27', '27')).toBe(false)
    expect(isInterState('27', '29')).toBe(true)
    expect(isInterState('27', '')).toBe(false) // unknown -> intra
    expect(isInterState('', '29')).toBe(false)
  })
})

describe('FEFO allocation', () => {
  const mk = (id: string, expiry: string, qty: number): AllocatableBatch => ({
    id,
    batchNumber: id,
    expiryDate: new Date(expiry),
    quantity: qty
  })

  it('takes from a single batch when it suffices', () => {
    const { allocations, shortfall } = allocateFefo([mk('A', '2027-01-01', 50)], 20)
    expect(shortfall).toBe(0)
    expect(allocations).toEqual([{ batchId: 'A', batchNumber: 'A', expiry: new Date('2027-01-01'), qty: 20 }])
  })

  it('spans multiple batches earliest-expiry first', () => {
    const batches = [mk('A', '2026-09-01', 10), mk('B', '2027-01-01', 100)]
    const { allocations, shortfall } = allocateFefo(batches, 25)
    expect(shortfall).toBe(0)
    expect(allocations.map((a) => [a.batchId, a.qty])).toEqual([
      ['A', 10],
      ['B', 15]
    ])
  })

  it('reports a shortfall when stock is insufficient', () => {
    const { allocations, shortfall } = allocateFefo([mk('A', '2027-01-01', 5)], 12)
    expect(shortfall).toBe(7)
    expect(allocations).toEqual([{ batchId: 'A', batchNumber: 'A', expiry: new Date('2027-01-01'), qty: 5 }])
  })

  it('never allocates more than requested', () => {
    const total = allocateFefo([mk('A', '2027-01-01', 100)], 3).allocations.reduce((s, a) => s + a.qty, 0)
    expect(total).toBe(3)
  })
})

describe('money helpers', () => {
  it('rounds to paise without float drift', () => {
    expect(round2(0.1 + 0.2)).toBe(0.3)
    expect(round2(2.005)).toBe(2.01)
  })

  it('renders Indian amount-in-words', () => {
    expect(amountInWords(0)).toBe('Rupees Zero Only')
    expect(amountInWords(1250)).toBe('Rupees One Thousand Two Hundred Fifty Only')
    expect(amountInWords(112.5)).toBe('Rupees One Hundred Twelve and Fifty Paise Only')
    expect(amountInWords(100000)).toContain('Lakh')
  })
})
