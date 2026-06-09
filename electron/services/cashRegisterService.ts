import type {
  CashRegisterDayDTO,
  CashRegisterDayInput,
  CashRegisterQuery,
  CashRegisterReport
} from '@shared/dto'
import type { CashDayStatus } from '@shared/enums'
import type { CashRegisterDay } from '../../src/generated/prisma/client'
import { getPrisma } from '../db/client'
import { requireUserId, requireAdmin } from './authService'
import { cashRegisterDayInputSchema, cashRegisterQuerySchema } from './validation'
import { round2 } from '@shared/money'
import { NotFoundError, ValidationError } from '../lib/errors'

/** Local calendar-day boundaries; `mid` (local noon) is the stable per-day key, matching the fridge log. */
function dayBounds(dateStr: string): { start: Date; end: Date; mid: Date } {
  const d = new Date(dateStr)
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0)
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999)
  const mid = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0, 0)
  return { start, end, mid }
}

function expected(opening: number, cashSales: number, cashExpenses: number, otherIn: number, otherOut: number): number {
  return round2(opening + cashSales - cashExpenses + otherIn - otherOut)
}

/** Cash actually received on CASH invoices + cash expenses for a day. Drives the auto totals. */
async function autoTotals(start: Date, end: Date): Promise<{ cashSales: number; cashExpenses: number }> {
  const prisma = getPrisma()
  const [saleAgg, expenseAgg] = await Promise.all([
    prisma.invoice.aggregate({
      _sum: { amountReceived: true },
      where: { status: 'ACTIVE', paymentMode: 'CASH', date: { gte: start, lte: end } }
    }),
    prisma.expense.aggregate({
      _sum: { amount: true },
      where: { paymentMode: 'CASH', date: { gte: start, lte: end } }
    })
  ])
  return {
    cashSales: round2(saleAgg._sum.amountReceived ?? 0),
    cashExpenses: round2(expenseAgg._sum.amount ?? 0)
  }
}

/** Assemble a DTO from a persisted row, recomputing live auto totals while the day is OPEN. */
function persistedToDTO(row: CashRegisterDay, cashSales: number, cashExpenses: number): CashRegisterDayDTO {
  const open = row.status === 'OPEN'
  const sales = open ? cashSales : row.cashSalesTotal
  const expenses = open ? cashExpenses : row.cashExpensesTotal
  const exp = open ? expected(row.openingCash, sales, expenses, row.otherInflow, row.otherOutflow) : row.expectedClosing
  const variance = open ? round2(row.actualClosing - exp) : row.variance
  return {
    id: row.id,
    date: row.date.toISOString(),
    openingCash: row.openingCash,
    cashSalesTotal: sales,
    cashExpensesTotal: expenses,
    otherInflow: row.otherInflow,
    otherOutflow: row.otherOutflow,
    expectedClosing: exp,
    actualClosing: row.actualClosing,
    variance,
    notes: row.notes,
    status: row.status as CashDayStatus,
    closedAt: row.closedAt ? row.closedAt.toISOString() : null,
    createdBy: row.createdBy
  }
}

export const cashRegisterService = {
  /**
   * The cash position for a day. Returns the persisted row (with live auto totals if OPEN), or a
   * transient draft (id: null) whose opening cash defaults to the most recent closed day's actual close.
   */
  async getDay(dateStr: string): Promise<CashRegisterDayDTO> {
    requireAdmin()
    const prisma = getPrisma()
    const { start, end, mid } = dayBounds(dateStr)
    const row = await prisma.cashRegisterDay.findUnique({ where: { date: mid } })
    const { cashSales, cashExpenses } = await autoTotals(start, end)

    if (row) return persistedToDTO(row, cashSales, cashExpenses)

    // Draft: default opening to the most recent CLOSED day before this date.
    const prev = await prisma.cashRegisterDay.findFirst({
      where: { status: 'CLOSED', date: { lt: mid } },
      orderBy: { date: 'desc' }
    })
    const openingCash = prev ? prev.actualClosing : 0
    return {
      id: null,
      date: mid.toISOString(),
      openingCash,
      cashSalesTotal: cashSales,
      cashExpensesTotal: cashExpenses,
      otherInflow: 0,
      otherOutflow: 0,
      expectedClosing: expected(openingCash, cashSales, cashExpenses, 0, 0),
      actualClosing: 0,
      variance: round2(0 - expected(openingCash, cashSales, cashExpenses, 0, 0)),
      notes: '',
      status: 'OPEN',
      closedAt: null,
      createdBy: ''
    }
  },

  /** Create/update the editable fields of an OPEN day. Auto totals + expected/variance are recomputed. */
  async save(input: CashRegisterDayInput): Promise<CashRegisterDayDTO> {
    requireAdmin()
    const data = cashRegisterDayInputSchema.parse(input)
    const createdBy = requireUserId()
    const prisma = getPrisma()
    const { start, end, mid } = dayBounds(data.date)

    const existing = await prisma.cashRegisterDay.findUnique({ where: { date: mid } })
    if (existing && existing.status === 'CLOSED') {
      throw new ValidationError('This day is closed. Reopen it before editing.')
    }

    const { cashSales, cashExpenses } = await autoTotals(start, end)
    const exp = expected(data.openingCash, cashSales, cashExpenses, data.otherInflow, data.otherOutflow)
    const variance = round2(data.actualClosing - exp)

    const row = await prisma.cashRegisterDay.upsert({
      where: { date: mid },
      create: {
        date: mid,
        openingCash: round2(data.openingCash),
        cashSalesTotal: cashSales,
        cashExpensesTotal: cashExpenses,
        otherInflow: round2(data.otherInflow),
        otherOutflow: round2(data.otherOutflow),
        expectedClosing: exp,
        actualClosing: round2(data.actualClosing),
        variance,
        notes: data.notes,
        status: 'OPEN',
        createdBy
      },
      update: {
        openingCash: round2(data.openingCash),
        cashSalesTotal: cashSales,
        cashExpensesTotal: cashExpenses,
        otherInflow: round2(data.otherInflow),
        otherOutflow: round2(data.otherOutflow),
        expectedClosing: exp,
        actualClosing: round2(data.actualClosing),
        variance,
        notes: data.notes
      }
    })
    return persistedToDTO(row, cashSales, cashExpenses)
  },

  /** Freeze the auto totals and lock the day. The row must be saved (persisted) and OPEN. */
  async close(dateStr: string): Promise<CashRegisterDayDTO> {
    requireAdmin()
    const prisma = getPrisma()
    const { start, end, mid } = dayBounds(dateStr)
    const existing = await prisma.cashRegisterDay.findUnique({ where: { date: mid } })
    if (!existing) throw new NotFoundError('Save the day before closing it.')
    if (existing.status === 'CLOSED') throw new ValidationError('This day is already closed.')

    const { cashSales, cashExpenses } = await autoTotals(start, end)
    const exp = expected(existing.openingCash, cashSales, cashExpenses, existing.otherInflow, existing.otherOutflow)
    const variance = round2(existing.actualClosing - exp)

    const row = await prisma.cashRegisterDay.update({
      where: { id: existing.id },
      data: {
        cashSalesTotal: cashSales,
        cashExpensesTotal: cashExpenses,
        expectedClosing: exp,
        variance,
        status: 'CLOSED',
        closedAt: new Date()
      }
    })
    return persistedToDTO(row, cashSales, cashExpenses)
  },

  /** Reopen a closed day. Appends a stamped correction line to notes (append-only correction trail). */
  async reopen(dateStr: string): Promise<CashRegisterDayDTO> {
    requireAdmin()
    const prisma = getPrisma()
    const userId = requireUserId()
    const { start, end, mid } = dayBounds(dateStr)
    const existing = await prisma.cashRegisterDay.findUnique({ where: { date: mid } })
    if (!existing) throw new NotFoundError('Cash register day not found.')
    if (existing.status === 'OPEN') throw new ValidationError('This day is already open.')

    const stamp = `[Reopened ${new Date().toISOString()} by ${userId}; prior close: expected ${existing.expectedClosing}, actual ${existing.actualClosing}, variance ${existing.variance}]`
    const notes = existing.notes ? `${existing.notes}\n${stamp}` : stamp

    const row = await prisma.cashRegisterDay.update({
      where: { id: existing.id },
      data: { status: 'OPEN', closedAt: null, notes }
    })
    const { cashSales, cashExpenses } = await autoTotals(start, end)
    return persistedToDTO(row, cashSales, cashExpenses)
  },

  async list(query: CashRegisterQuery): Promise<CashRegisterDayDTO[]> {
    const q = cashRegisterQuerySchema.parse(query)
    const { start } = dayBounds(q.from)
    const { end } = dayBounds(q.to)
    const rows = await getPrisma().cashRegisterDay.findMany({
      where: { date: { gte: start, lte: end } },
      orderBy: { date: 'desc' }
    })
    // For OPEN rows in a historical list, recompute live totals per day.
    const out: CashRegisterDayDTO[] = []
    for (const r of rows) {
      if (r.status === 'OPEN') {
        const b = dayBounds(r.date.toISOString())
        const t = await autoTotals(b.start, b.end)
        out.push(persistedToDTO(r, t.cashSales, t.cashExpenses))
      } else {
        out.push(persistedToDTO(r, r.cashSalesTotal, r.cashExpensesTotal))
      }
    }
    return out
  },

  async report(query: CashRegisterQuery): Promise<CashRegisterReport> {
    const rows = await this.list(query)
    let totalCashSales = 0
    let totalCashExpenses = 0
    let totalVariance = 0
    let daysClosed = 0
    for (const r of rows) {
      totalCashSales = round2(totalCashSales + r.cashSalesTotal)
      totalCashExpenses = round2(totalCashExpenses + r.cashExpensesTotal)
      totalVariance = round2(totalVariance + r.variance)
      if (r.status === 'CLOSED') daysClosed += 1
    }
    return { rows, totalCashSales, totalCashExpenses, totalVariance, daysClosed }
  }
}
