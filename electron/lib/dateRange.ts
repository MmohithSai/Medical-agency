// H1: central server-side date-range normalization. Callers (register/report screens) send
// either a bare calendar date ("YYYY-MM-DD") or a full ISO timestamp. `new Date("YYYY-MM-DD")`
// parses to UTC-midnight, so `lte: new Date(to)` dropped every record after the start of the
// `to` day — undercounting sales, GST, expenses and statutory registers.
//
// These helpers interpret the leading calendar date as a LOCAL date (the app is an offline,
// single-timezone India deployment — IST) and return local start-of-day / end-of-day bounds,
// so a `from..to` range is inclusive of the whole `to` day (through 23:59:59.999 local).
// Pure (no Electron) so it is unit-tested directly.

const DATE_PREFIX = /^(\d{4})-(\d{2})-(\d{2})/

/** Local 00:00:00.000 of the calendar date in `input` (accepts "YYYY-MM-DD" or full ISO). */
export function startOfLocalDay(input: string): Date {
  const m = DATE_PREFIX.exec(input)
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0)
  const d = new Date(input)
  d.setHours(0, 0, 0, 0)
  return d
}

/** Local 23:59:59.999 of the calendar date in `input` (accepts "YYYY-MM-DD" or full ISO). */
export function endOfLocalDay(input: string): Date {
  const m = DATE_PREFIX.exec(input)
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59, 999)
  const d = new Date(input)
  d.setHours(23, 59, 59, 999)
  return d
}

/**
 * Prisma `{ gte, lte }` filter for an inclusive `from..to` date range. Use this for every
 * date-range filter so the `to` day is always fully included regardless of caller format.
 */
export function dateRangeFromInput(from: string, to: string): { gte: Date; lte: Date } {
  return { gte: startOfLocalDay(from), lte: endOfLocalDay(to) }
}
