// Centralised money helpers. Money is stored as Float (rupees) and ALWAYS rounded to 2dp
// (paise) at every computed boundary to keep line totals and tax sums deterministic.

/** Round to 2 decimal places (paise), avoiding binary float drift. */
export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

/** Sum a list of money values, rounding the result to paise. */
export function sumMoney(values: number[]): number {
  return round2(values.reduce((a, b) => a + b, 0))
}

/** Format a rupee amount for display, e.g. 1234.5 -> "₹1,234.50". */
export function formatINR(value: number): string {
  return '₹' + round2(value).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen'
]
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

function twoDigits(n: number): string {
  if (n < 20) return ONES[n]
  const t = Math.floor(n / 10)
  const o = n % 10
  return TENS[t] + (o ? ' ' + ONES[o] : '')
}

function threeDigits(n: number): string {
  const h = Math.floor(n / 100)
  const r = n % 100
  let s = ''
  if (h) s += ONES[h] + ' Hundred'
  if (r) s += (s ? ' ' : '') + twoDigits(r)
  return s
}

/** Indian-numbering amount-in-words for invoices, e.g. "Rupees One Thousand Two Hundred and Fifty Only". */
export function amountInWords(value: number): string {
  const rounded = round2(value)
  let rupees = Math.floor(rounded)
  const paise = Math.round((rounded - rupees) * 100)

  if (rupees === 0 && paise === 0) return 'Rupees Zero Only'

  const parts: string[] = []
  const crore = Math.floor(rupees / 10000000)
  rupees %= 10000000
  const lakh = Math.floor(rupees / 100000)
  rupees %= 100000
  const thousand = Math.floor(rupees / 1000)
  rupees %= 1000
  const hundred = rupees

  if (crore) parts.push(threeDigits(crore) + ' Crore')
  if (lakh) parts.push(twoDigits(lakh) + ' Lakh')
  if (thousand) parts.push(twoDigits(thousand) + ' Thousand')
  if (hundred) parts.push(threeDigits(hundred))

  let words = 'Rupees ' + parts.join(' ').trim()
  if (paise) words += ' and ' + twoDigits(paise) + ' Paise'
  return words + ' Only'
}
