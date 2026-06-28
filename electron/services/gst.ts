import { round2 } from '@shared/money'
import { ValidationError } from '../lib/errors'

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

/** Extract the 2-digit state code from a 15-char GSTIN (first two chars). '' if not derivable. */
export function deriveStateCodeFromGstin(gstin: string): string {
  const g = (gstin || '').trim().toUpperCase()
  if (!/^[0-9]{2}[A-Z0-9]{13}$/.test(g)) return ''
  return g.slice(0, 2)
}

/** A customer's effective state code: an explicit value wins, else derive it from the GSTIN. */
export function resolveCustomerStateCode(stateCode: string, gstin: string): string {
  const s = (stateCode || '').trim()
  if (s) return s
  return deriveStateCodeFromGstin(gstin)
}

/**
 * M1: resolve GST jurisdiction for an invoice, or throw if it cannot be determined safely.
 *  - The agency state code is mandatory (set in Settings) — without it CGST/SGST vs IGST is undefined.
 *  - A *registered* customer (has a GSTIN) must have a resolvable state; otherwise an inter-state
 *    sale could be silently taxed as intra-state. Block instead of guessing.
 *  - An unregistered walk-in (no GSTIN, no state) is treated as intra-state (standard B2C).
 */
export function resolveJurisdiction(
  agencyStateCode: string,
  customerStateCode: string,
  customerGstin: string
): { isInterState: boolean; customerStateCode: string } {
  const agency = (agencyStateCode || '').trim()
  if (!agency) {
    throw new ValidationError('Agency state code is not set. Configure it in Settings before billing.')
  }
  const resolved = resolveCustomerStateCode(customerStateCode, customerGstin)
  const hasGstin = (customerGstin || '').trim() !== ''
  if (hasGstin && !resolved) {
    throw new ValidationError(
      'Customer has a GSTIN but no resolvable state. Set the customer state to determine CGST/SGST vs IGST.'
    )
  }
  return { isInterState: resolved !== '' && resolved !== agency, customerStateCode: resolved }
}
