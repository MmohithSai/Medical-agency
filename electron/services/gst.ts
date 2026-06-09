import { round2 } from '@shared/money'

export interface LineTax {
  taxableValue: number
  cgst: number
  sgst: number
  igst: number
  lineTax: number
  lineTotal: number
}

/**
 * Per-line GST. Intra-state -> CGST + SGST (half each, SGST absorbs the rounding remainder).
 * Inter-state -> IGST. Tax is computed per line and summed at the invoice level.
 */
export function computeLineTax(
  taxableValue: number,
  gstRatePercent: number,
  isInterState: boolean
): LineTax {
  const taxable = round2(taxableValue)
  const lineTax = round2((taxable * gstRatePercent) / 100)
  let cgst = 0
  let sgst = 0
  let igst = 0
  if (isInterState) {
    igst = lineTax
  } else {
    cgst = round2(lineTax / 2)
    sgst = round2(lineTax - cgst) // remainder to SGST so cgst+sgst === lineTax exactly
  }
  return { taxableValue: taxable, cgst, sgst, igst, lineTax, lineTotal: round2(taxable + lineTax) }
}

/** Inter-state when both state codes are known and differ. Otherwise treat as intra-state. */
export function isInterState(agencyStateCode: string, customerStateCode: string): boolean {
  const a = (agencyStateCode || '').trim()
  const c = (customerStateCode || '').trim()
  if (!a || !c) return false
  return a !== c
}
