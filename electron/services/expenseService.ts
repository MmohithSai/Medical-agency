import type {
  ExpenseDTO,
  ExpenseInput,
  ExpenseQuery,
  ExpenseReport,
  ExpenseCategoryTotal
} from '@shared/dto'
import type { ExpenseCategory, ExpensePaymentMode } from '@shared/enums'
import type { Expense } from '../../src/generated/prisma/client'
import { getPrisma } from '../db/client'
import { requireUserId, requireAdmin } from './authService'
import { dateRangeFromInput } from '../lib/dateRange'
import { expenseInputSchema, expenseQuerySchema } from './validation'
import { round2 } from '@shared/money'
import { NotFoundError } from '../lib/errors'

function toDTO(e: Expense): ExpenseDTO {
  return {
    id: e.id,
    date: e.date.toISOString(),
    category: e.category as ExpenseCategory,
    description: e.description,
    amount: e.amount,
    paymentMode: e.paymentMode as ExpensePaymentMode,
    isRecurring: e.isRecurring,
    notes: e.notes,
    createdBy: e.createdBy,
    createdAt: e.createdAt.toISOString()
  }
}

export const expenseService = {
  async create(input: ExpenseInput): Promise<ExpenseDTO> {
    requireAdmin()
    const data = expenseInputSchema.parse(input)
    const createdBy = requireUserId()
    const row = await getPrisma().expense.create({
      data: {
        date: data.date ? new Date(data.date) : new Date(),
        category: data.category,
        description: data.description,
        amount: round2(data.amount),
        paymentMode: data.paymentMode,
        isRecurring: data.isRecurring,
        notes: data.notes,
        createdBy
      }
    })
    return toDTO(row)
  },

  async update(id: string, input: ExpenseInput): Promise<ExpenseDTO> {
    requireAdmin()
    const data = expenseInputSchema.parse(input)
    const existing = await getPrisma().expense.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError('Expense not found')
    const row = await getPrisma().expense.update({
      where: { id },
      data: {
        date: data.date ? new Date(data.date) : existing.date,
        category: data.category,
        description: data.description,
        amount: round2(data.amount),
        paymentMode: data.paymentMode,
        isRecurring: data.isRecurring,
        notes: data.notes
      }
    })
    return toDTO(row)
  },

  async remove(id: string): Promise<{ deleted: boolean }> {
    requireAdmin()
    const existing = await getPrisma().expense.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError('Expense not found')
    await getPrisma().expense.delete({ where: { id } })
    return { deleted: true }
  },

  async list(query: ExpenseQuery = {}): Promise<ExpenseDTO[]> {
    const q = expenseQuerySchema.parse(query)
    const where: Record<string, unknown> = {}
    if (q.from && q.to) where.date = dateRangeFromInput(q.from, q.to)
    if (q.category) where.category = q.category
    const rows = await getPrisma().expense.findMany({ where, orderBy: { date: 'desc' } })
    return rows.map(toDTO)
  },

  /** Totals by category + recurring count for the period (drives the monthly expense view). */
  async report(range?: { from: string; to: string }): Promise<ExpenseReport> {
    const where: Record<string, unknown> = {}
    if (range?.from && range?.to) where.date = dateRangeFromInput(range.from, range.to)
    const rows = await getPrisma().expense.findMany({ where })

    const byCat = new Map<ExpenseCategory, ExpenseCategoryTotal>()
    let totalAmount = 0
    let totalCount = 0
    let recurringCount = 0
    for (const r of rows) {
      const cat = r.category as ExpenseCategory
      const t = byCat.get(cat) ?? { category: cat, total: 0, count: 0 }
      t.total = round2(t.total + r.amount)
      t.count += 1
      byCat.set(cat, t)
      totalAmount = round2(totalAmount + r.amount)
      totalCount += 1
      if (r.isRecurring) recurringCount += 1
    }

    return {
      byCategory: [...byCat.values()].sort((a, b) => b.total - a.total),
      totalAmount,
      totalCount,
      recurringCount
    }
  }
}
