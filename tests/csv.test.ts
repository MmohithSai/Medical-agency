import { describe, it, expect } from 'vitest'
import { csvCell } from '../electron/lib/csv'

// H5: CSV cells must neutralize spreadsheet formula injection.
describe('csvCell — formula injection neutralization', () => {
  it('neutralizes leading =, +, @ with a single quote', () => {
    expect(csvCell('=1+1')).toBe("'=1+1")
    expect(csvCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)")
    expect(csvCell('+1234567890')).toBe("'+1234567890")
  })

  it('neutralizes a dangerous leading - (e.g. -2+3+cmd payload)', () => {
    expect(csvCell('-2+3+cmd|calc')).toBe("'-2+3+cmd|calc")
  })

  it('keeps number-typed negatives numeric, prefixes string negatives (Excel hides the quote)', () => {
    expect(csvCell(-50)).toBe('-50') // number type -> stays numeric
    expect(csvCell('-50.00')).toBe("'-50.00") // string -> neutralized (renders as -50.00 text)
  })

  it('neutralizes the classic command-injection payload', () => {
    const payload = '=cmd|\' /C calc\'!A0'
    const out = csvCell(payload)
    expect(out.startsWith("'") || out.startsWith('"\'')).toBe(true)
    // Quoted because it contains a comma-free but quote-containing string -> RFC4180 quoting
    expect(out).toContain("'=cmd")
  })

  it('still applies RFC-4180 quoting for commas/quotes/newlines', () => {
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('she said "hi"')).toBe('"she said ""hi"""')
  })

  it('does not neutralize safe leading text', () => {
    expect(csvCell('Acme Pharmacy')).toBe('Acme Pharmacy')
    expect(csvCell('PARA500')).toBe('PARA500')
  })

  it('handles numbers and empty values', () => {
    expect(csvCell(1234.5)).toBe('1234.5')
    expect(csvCell('')).toBe('')
  })
})
