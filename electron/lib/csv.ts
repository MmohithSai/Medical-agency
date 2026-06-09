// H5: CSV/formula-injection-safe cell encoding for register/report exports. A string cell
// beginning with =, +, -, @ (or a tab/CR control char) is interpreted as a formula by
// Excel/Sheets and can run attacker-controlled content from fields like customer names, notes,
// or descriptions. We neutralize those by prefixing a single quote (which Excel hides — the
// literal text still displays), then apply RFC-4180 quoting.
//
// `number`-typed cells are emitted as plain numbers (they can never be formulas), so numeric
// columns stay numeric. A negative value formatted into a STRING gets the safe prefix, which
// Excel renders transparently. Pure + testable.

const FORMULA_LEAD = /^[=+\-@\t\r]/

/** RFC-4180 cell with formula-injection neutralization. Numbers are never treated as formulas. */
export function csvCell(value: string | number): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : ''
  }
  let s = String(value ?? '')
  if (FORMULA_LEAD.test(s)) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
