import type { BatchDTO, AuditLogDTO, DashboardSummary } from '@shared/dto'
import type { ExpiryQuery } from '@shared/ipc'
import type { AuditAction } from '@shared/enums'
import { getPrisma } from '../db/client'
import { toBatchDTO } from '../repositories/mappers'

function startOfToday(): Date {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}
function daysFromNow(days: number): Date {
  const d = startOfToday()
  d.setDate(d.getDate() + days)
  return d
}

export const inventoryService = {
  async batchesByProduct(productId: string): Promise<BatchDTO[]> {
    const prisma = getPrisma()
    const rows = await prisma.batch.findMany({
      where: { productId },
      orderBy: [{ expiryDate: 'asc' }]
    })
    return rows.map(toBatchDTO)
  },

  async expiry(query: ExpiryQuery): Promise<BatchDTO[]> {
    const prisma = getPrisma()
    const where: Record<string, unknown> = { quantity: { gt: 0 } }
    if (query.expired) {
      where.expiryDate = { lt: startOfToday() }
    } else if (query.withinDays) {
      where.expiryDate = { gte: startOfToday(), lte: daysFromNow(query.withinDays) }
    }
    const rows = await prisma.batch.findMany({
      where,
      orderBy: [{ expiryDate: 'asc' }],
      include: { product: true }
    })
    return rows.map((b) => ({
      ...toBatchDTO(b),
      productName: b.product.productName,
      productCode: b.product.productCode,
      unitType: b.product.unitType
    }))
  },

  async audit(productId?: string): Promise<AuditLogDTO[]> {
    const prisma = getPrisma()
    const rows = await prisma.inventoryAuditLog.findMany({
      where: productId ? { productId } : {},
      orderBy: { date: 'desc' },
      take: 500,
      include: { product: true }
    })
    return rows.map((a) => ({
      id: a.id,
      date: a.date.toISOString(),
      productId: a.productId,
      productName: a.product.productName,
      batchId: a.batchId,
      action: a.action as AuditAction,
      quantityDelta: a.quantityDelta,
      referenceId: a.referenceId,
      referenceType: a.referenceType,
      note: a.note
    }))
  },

  async dashboard(): Promise<DashboardSummary> {
    const prisma = getPrisma()
    const products = await prisma.product.findMany({
      where: { isActive: true },
      select: { currentStock: true, minimumStockLevel: true, purchasePrice: true }
    })
    const totalProducts = products.length
    const totalStockValue = products.reduce((s, p) => s + p.currentStock * p.purchasePrice, 0)
    const lowStockCount = products.filter((p) => p.currentStock <= p.minimumStockLevel).length

    const today = startOfToday()
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1)

    const [todayAgg, monthAgg, expiringSoon] = await Promise.all([
      prisma.invoice.aggregate({
        where: { status: 'ACTIVE', date: { gte: today } },
        _sum: { grandTotal: true }
      }),
      prisma.invoice.aggregate({
        where: { status: 'ACTIVE', date: { gte: monthStart } },
        _sum: { grandTotal: true }
      }),
      prisma.batch.count({
        where: { quantity: { gt: 0 }, expiryDate: { gte: today, lte: daysFromNow(90) } }
      })
    ])

    return {
      totalProducts,
      totalStockValue: Math.round(totalStockValue * 100) / 100,
      todaysSales: todayAgg._sum.grandTotal ?? 0,
      monthlySales: monthAgg._sum.grandTotal ?? 0,
      lowStockCount,
      expiringSoonCount: expiringSoon
    }
  }
}
