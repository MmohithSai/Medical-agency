import { describe, it, expect } from 'vitest'
import { startOfLocalDay, endOfLocalDay, dateRangeFromInput } from '../electron/lib/dateRange'

// H1: date-range filters must include the whole `to` day (through 23:59:59.999 local),
// regardless of whether the caller passes a bare "YYYY-MM-DD" or a full ISO timestamp.
describe('date-range normalization (H1)', () => {
  it('startOfLocalDay is local midnight of the given calendar date', () => {
    const d = startOfLocalDay('2026-06-09')
    expect([d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()]).toEqual([0, 0, 0, 0])
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 5, 9])
  })

  it('endOfLocalDay is local 23:59:59.999 of the given calendar date', () => {
    const d = endOfLocalDay('2026-06-09')
    expect([d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()]).toEqual([23, 59, 59, 999])
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 5, 9])
  })

  it('includes a record late on the `to` day (the original undercount bug)', () => {
    const { gte, lte } = dateRangeFromInput('2026-06-09', '2026-06-09')
    const lateInDay = new Date(2026, 5, 9, 22, 30, 0) // 10:30 PM local on the to-date
    expect(lateInDay.getTime()).toBeGreaterThanOrEqual(gte.getTime())
    expect(lateInDay.getTime()).toBeLessThanOrEqual(lte.getTime())
  })

  it('a same-day range spans almost exactly 24h', () => {
    const { gte, lte } = dateRangeFromInput('2026-06-09', '2026-06-09')
    expect(lte.getTime() - gte.getTime()).toBe(86_399_999)
  })

  it('derives the calendar date from the leading YYYY-MM-DD of a full ISO string', () => {
    const d = endOfLocalDay('2026-06-09T10:00:00.000Z')
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 5, 9])
    expect(d.getHours()).toBe(23)
  })

  it('excludes a record on the day after `to`', () => {
    const { lte } = dateRangeFromInput('2026-06-01', '2026-06-09')
    const nextDay = new Date(2026, 5, 10, 0, 0, 1)
    expect(nextDay.getTime()).toBeGreaterThan(lte.getTime())
  })
})
