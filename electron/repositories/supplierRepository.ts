import type { Prisma as PrismaClientType, Tx } from '../db/client'
import { getPrisma } from '../db/client'

type Client = PrismaClientType | Tx
const db = (c?: Client): Client => c ?? getPrisma()

export const supplierRepository = {
  async list(search?: string, c?: Client) {
    const where = search
      ? {
          OR: [
            { supplierName: { contains: search } },
            { contactPerson: { contains: search } },
            { phone: { contains: search } },
            { gstNumber: { contains: search } }
          ]
        }
      : {}
    return db(c).supplier.findMany({ where, orderBy: { supplierName: 'asc' } })
  },
  async getById(id: string, c?: Client) {
    return db(c).supplier.findUnique({ where: { id } })
  },
  async create(data: Parameters<Client['supplier']['create']>[0]['data'], c?: Client) {
    return db(c).supplier.create({ data })
  },
  async update(id: string, data: Parameters<Client['supplier']['update']>[0]['data'], c?: Client) {
    return db(c).supplier.update({ where: { id }, data })
  },
  async deactivate(id: string, c?: Client) {
    return db(c).supplier.update({ where: { id }, data: { isActive: false } })
  },
  async hardDelete(id: string, c?: Client) {
    return db(c).supplier.delete({ where: { id } })
  },
  async countPurchases(id: string, c?: Client) {
    return db(c).purchase.count({ where: { supplierId: id } })
  }
}
