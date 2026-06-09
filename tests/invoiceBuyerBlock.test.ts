import { describe, it, expect } from 'vitest'
import { buyerBlock } from '../electron/lib/invoiceBuyerBlock'
import type { InvoiceDTO } from '@shared/dto'

// Minimal InvoiceDTO factory — only the fields buyerBlock reads matter here.
function inv(overrides: Partial<InvoiceDTO>): InvoiceDTO {
  return {
    id: 'i1',
    invoiceNumber: 'INV-1',
    date: '2026-06-09T00:00:00.000Z',
    customerId: 'c1',
    customerName: 'Acme Pharmacy',
    customerAddress: '12 MG Road, Pune',
    customerGstNumber: '27ABCDE1234F1Z5',
    customerDrugLicenseNumber: 'MH-PUN-20B-1234',
    customerStateCode: '27',
    customerPhone: '9876543210',
    isInterState: false,
    subtotal: 0, discount: 0, taxableTotal: 0, cgstTotal: 0, sgstTotal: 0,
    igstTotal: 0, taxTotal: 0, roundOff: 0, grandTotal: 0,
    paymentMode: 'CASH', amountReceived: 0, status: 'ACTIVE',
    cancelledAt: null, notes: '', lineItems: [], createdAt: '2026-06-09T00:00:00.000Z',
    ...overrides
  }
}

// C4: the invoice PDF must carry the mandatory Rule-46 buyer fields.
describe('invoice PDF buyer block (C4)', () => {
  it('renders all buyer fields when present', () => {
    const html = buyerBlock(inv({}))
    expect(html).toContain('Acme Pharmacy')
    expect(html).toContain('12 MG Road, Pune')
    expect(html).toContain('27ABCDE1234F1Z5')
    expect(html).toContain('MH-PUN-20B-1234')
    expect(html).toContain('State code: 27')
    expect(html).toContain('Ph: 9876543210')
  })

  it('skips optional fields cleanly for a walk-in customer (no empty labels)', () => {
    const html = buyerBlock(
      inv({
        customerName: 'Walk-in Customer',
        customerAddress: '',
        customerGstNumber: '',
        customerDrugLicenseNumber: '',
        customerStateCode: '',
        customerPhone: ''
      })
    )
    expect(html).toBe('<b>Walk-in Customer</b>')
    expect(html).not.toContain('GSTIN:')
    expect(html).not.toContain('D.L. No:')
  })

  it('HTML-escapes buyer fields to prevent markup injection', () => {
    const html = buyerBlock(inv({ customerName: 'A & B <script>', customerAddress: '' }))
    expect(html).toContain('A &amp; B &lt;script&gt;')
    expect(html).not.toContain('<script>')
  })
})
