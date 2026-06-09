import type { Prisma as PrismaClientType, Tx } from '../db/client'
import { getPrisma } from '../db/client'

type Client = PrismaClientType | Tx
const db = (c?: Client): Client => c ?? getPrisma()

export const customerRepository = {
  async list(search?: string, c?: Client) {
    const where = search
      ? {
          OR: [
            { name: { contains: search } },
            { phone: { contains: search } },
            { gstNumber: { contains: search } }
          ]
        }
      : {}
    return db(c).customer.findMany({ where, orderBy: { name: 'asc' } })
  },
  async getById(id: string, c?: Client) {
    return db(c).customer.findUnique({ where: { id } })
  },
  async create(data: Parameters<Client['customer']['create']>[0]['data'], c?: Client) {
    return db(c).customer.create({ data })
  },
  async update(id: string, data: Parameters<Client['customer']['update']>[0]['data'], c?: Client) {
    return db(c).customer.update({ where: { id }, data })
  },
  async deactivate(id: string, c?: Client) {
    return db(c).customer.update({ where: { id }, data: { isActive: false } })
  },
  async hardDelete(id: string, c?: Client) {
    return db(c).customer.delete({ where: { id } })
  },
  async countInvoices(id: string, c?: Client) {
    return db(c).invoice.count({ where: { customerId: id } })
  }
}
