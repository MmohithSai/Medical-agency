import type { GlobalSearchItem, GlobalSearchResults } from '@shared/dto'
import { getPrisma } from '../db/client'
import { formatINR } from '@shared/money'

const PER_GROUP = 6

/**
 * Global search across the core entities. Designed to be extended later with
 * H1 entries, complaints and deliveries (just push more groups into `items`).
 */
export const searchService = {
  async global(rawQuery: string): Promise<GlobalSearchResults> {
    const query = (rawQuery ?? '').trim()
    if (query.length < 2) return { items: [], total: 0 }
    const prisma = getPrisma()
    const items: GlobalSearchItem[] = []

    const [products, customers, suppliers, invoices] = await Promise.all([
      prisma.product.findMany({
        where: {
          OR: [
            { productName: { contains: query } },
            { productCode: { contains: query } },
            { genericName: { contains: query } },
            { brandName: { contains: query } }
          ]
        },
        take: PER_GROUP,
        orderBy: { productName: 'asc' }
      }),
      prisma.customer.findMany({
        where: { OR: [{ name: { contains: query } }, { phone: { contains: query } }, { gstNumber: { contains: query } }] },
        take: PER_GROUP,
        orderBy: { name: 'asc' }
      }),
      prisma.supplier.findMany({
        where: { OR: [{ supplierName: { contains: query } }, { phone: { contains: query } }, { gstNumber: { contains: query } }] },
        take: PER_GROUP,
        orderBy: { supplierName: 'asc' }
      }),
      prisma.invoice.findMany({
        where: { OR: [{ invoiceNumber: { contains: query } }, { customer: { name: { contains: query } } }] },
        take: PER_GROUP,
        orderBy: { date: 'desc' },
        include: { customer: true }
      })
    ])

    for (const p of products) {
      items.push({ type: 'product', id: p.id, label: p.productName, sublabel: `${p.productCode} · stock ${p.currentStock}` })
    }
    for (const c of customers) {
      items.push({ type: 'customer', id: c.id, label: c.name, sublabel: [c.customerType, c.phone].filter(Boolean).join(' · ') })
    }
    for (const s of suppliers) {
      items.push({ type: 'supplier', id: s.id, label: s.supplierName, sublabel: [s.phone, s.gstNumber].filter(Boolean).join(' · ') })
    }
    for (const inv of invoices) {
      items.push({
        type: 'invoice',
        id: inv.id,
        label: inv.invoiceNumber,
        sublabel: `${inv.customer.name} · ${formatINR(inv.grandTotal)}${inv.status === 'CANCELLED' ? ' · CANCELLED' : ''}`
      })
    }

    return { items, total: items.length }
  }
}
