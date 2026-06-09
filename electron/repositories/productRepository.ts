import type { Prisma as PrismaClientType, Tx } from '../db/client'
import { getPrisma } from '../db/client'
import type { ProductListQuery } from '@shared/ipc'

type Client = PrismaClientType | Tx
const db = (c?: Client): Client => c ?? getPrisma()

export const productRepository = {
  async list(query: ProductListQuery = {}, c?: Client) {
    const where: Record<string, unknown> = {}
    if (query.onlyActive) where.isActive = true
    if (query.category) where.category = query.category
    if (query.search) {
      const s = query.search
      where.OR = [
        { productName: { contains: s } },
        { productCode: { contains: s } },
        { genericName: { contains: s } },
        { brandName: { contains: s } }
      ]
    }
    const rows = await db(c).product.findMany({ where, orderBy: { productName: 'asc' } })
    // lowStock / outOfStock are filtered in the service after fetch (depend on cache value)
    return rows
  },

  async getById(id: string, c?: Client) {
    return db(c).product.findUnique({ where: { id } })
  },

  async getByCode(productCode: string, c?: Client) {
    return db(c).product.findUnique({ where: { productCode } })
  },

  async create(data: Parameters<Client['product']['create']>[0]['data'], c?: Client) {
    return db(c).product.create({ data })
  },

  async update(id: string, data: Parameters<Client['product']['update']>[0]['data'], c?: Client) {
    return db(c).product.update({ where: { id }, data })
  },

  async deactivate(id: string, c?: Client) {
    return db(c).product.update({ where: { id }, data: { isActive: false } })
  },

  async hardDelete(id: string, c?: Client) {
    return db(c).product.delete({ where: { id } })
  },

  async countReferences(id: string, c?: Client) {
    const client = db(c)
    const [purchaseLines, invoiceLines, batches] = await Promise.all([
      client.purchaseLineItem.count({ where: { productId: id } }),
      client.invoiceLineItem.count({ where: { productId: id } }),
      client.batch.count({ where: { productId: id } })
    ])
    return { purchaseLines, invoiceLines, batches }
  },

  async categories(c?: Client) {
    const rows = await db(c).product.findMany({
      where: { category: { not: '' } },
      distinct: ['category'],
      select: { category: true },
      orderBy: { category: 'asc' }
    })
    return rows.map((r) => r.category)
  }
}
