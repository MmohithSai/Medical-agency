import type { InvoiceDTO } from '@shared/dto'

// HTML-escape for invoice text. Kept here (no Electron import) so the buyer block is unit-testable.
function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/**
 * C4 — Rule-46 "Bill To" buyer block for the invoice PDF. Renders the buyer name plus address,
 * GSTIN, drug-license number, state code, and phone whenever present. Optional fields are
 * skipped cleanly (e.g. a walk-in customer with no GSTIN), so the block never shows empty labels.
 */
export function buyerBlock(inv: InvoiceDTO): string {
  const lines: string[] = [`<b>${esc(inv.customerName)}</b>`]
  if (inv.customerAddress) lines.push(esc(inv.customerAddress))
  if (inv.customerPhone) lines.push('Ph: ' + esc(inv.customerPhone))
  if (inv.customerGstNumber) lines.push('<b>GSTIN:</b> ' + esc(inv.customerGstNumber))
  if (inv.customerDrugLicenseNumber) lines.push('<b>D.L. No:</b> ' + esc(inv.customerDrugLicenseNumber))
  if (inv.customerStateCode) lines.push('State code: ' + esc(inv.customerStateCode))
  return lines.join('<br>')
}
