import type {
  SalesReport,
  SalesReportRow,
  PurchaseReport,
  PurchaseReportRow,
  InventoryReport,
  InventoryReportRow,
  GstSummary,
  GstRateSummaryRow
} from '@shared/dto'
import type { InvoiceStatus } from '@shared/enums'
import { getPrisma } from '../db/client'
import { requireAdmin } from './authService'
import { dateRangeFromInput } from '../lib/dateRange'
import { round2 } from '@shared/money'

type DateRange = { from: string; to: string } | undefined

function rangeWhere(range: DateRange): Record<string, unknown> {
  if (!range?.from || !range?.to) return {}
  return { date: dateRangeFromInput(range.from, range.to) }
}

/** Accumulate per-line GST into a rate bucket map. */
function addToRateMap(
  map: Map<number, GstRateSummaryRow>,
  rate: number,
  taxable: number,
  cgst: number,
  sgst: number,
  igst: number
): void {
  const row = map.get(rate) ?? { rate, taxableValue: 0, cgst: 0, sgst: 0, igst: 0, tax: 0 }
  row.taxableValue = round2(row.taxableValue + taxable)
  row.cgst = round2(row.cgst + cgst)
  row.sgst = round2(row.sgst + sgst)
  row.igst = round2(row.igst + igst)
  row.tax = round2(row.cgst + row.sgst + row.igst)
  map.set(rate, row)
}

export const reportService = {
  /** Sales register + output-tax-by-rate summary. Totals count ACTIVE invoices only. */
  async sales(range: DateRange): Promise<SalesReport> {
    requireAdmin()
    const prisma = getPrisma()
    const invoices = await prisma.invoice.findMany({
      where: rangeWhere(range),
      orderBy: { date: 'desc' },
      include: { customer: true, lineItems: true }
    })

    const rows: SalesReportRow[] = []
    const rateMap = new Map<number, GstRateSummaryRow>()
    let invoiceCount = 0
    let taxableTotal = 0
    let taxTotal = 0
    let grandTotal = 0

    for (const inv of invoices) {
      rows.push({
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        date: inv.date.toISOString(),
        customerName: inv.customer.name,
        taxableTotal: inv.taxableTotal,
        taxTotal: inv.taxTotal,
        grandTotal: inv.grandTotal,
        status: inv.status as InvoiceStatus
      })
      if (inv.status !== 'ACTIVE') continue
      invoiceCount += 1
      taxableTotal = round2(taxableTotal + inv.taxableTotal)
      taxTotal = round2(taxTotal + inv.taxTotal)
      grandTotal = round2(grandTotal + inv.grandTotal)
      for (const li of inv.lineItems) {
        addToRateMap(rateMap, li.gstRatePercent, li.taxableValue, li.cgst, li.sgst, li.igst)
      }
    }

    return {
      rows,
      invoiceCount,
      taxableTotal,
      taxTotal,
      grandTotal,
      gstByRate: [...rateMap.values()].sort((a, b) => a.rate - b.rate)
    }
  },

  /** Purchase register with a derived input-tax estimate (product GST rate × line value). */
  async purchases(range: DateRange): Promise<PurchaseReport> {
    requireAdmin()
    const prisma = getPrisma()
    const purchases = await prisma.purchase.findMany({
      where: { status: 'ACTIVE', ...rangeWhere(range) },
      orderBy: { date: 'desc' },
      include: { supplier: true, lineItems: { include: { product: true } } }
    })

    const rows: PurchaseReportRow[] = []
    let totalAmount = 0
    let estimatedInputTax = 0
    for (const p of purchases) {
      // Treat each line total as the taxable base; estimated input GST = base × rate / (100 + rate)
      // would assume tax-inclusive, but purchase prices here are entered exclusive, so use × rate/100.
      const lineTax = p.lineItems.reduce((s, li) => s + (li.lineTotal * li.product.gstRatePercent) / 100, 0)
      const est = round2(lineTax)
      rows.push({
        purchaseId: p.id,
        date: p.date.toISOString(),
        supplierName: p.supplier.supplierName,
        referenceNo: p.referenceNo,
        totalAmount: p.totalAmount,
        estimatedInputTax: est
      })
      totalAmount = round2(totalAmount + p.totalAmount)
      estimatedInputTax = round2(estimatedInputTax + est)
    }
    return { rows, purchaseCount: rows.length, totalAmount, estimatedInputTax }
  },

  /** Current stock snapshot (not date-ranged) — value at purchase price, low/out flags. */
  async inventory(): Promise<InventoryReport> {
    requireAdmin()
    const prisma = getPrisma()
    const products = await prisma.product.findMany({
      where: { isActive: true },
      orderBy: { productName: 'asc' }
    })
    const rows: InventoryReportRow[] = []
    let totalStockValue = 0
    let lowStockCount = 0
    let outOfStockCount = 0
    for (const p of products) {
      const stockValue = round2(p.currentStock * p.purchasePrice)
      const low = p.currentStock <= p.minimumStockLevel
      rows.push({
        productId: p.id,
        productCode: p.productCode,
        productName: p.productName,
        currentStock: p.currentStock,
        minimumStockLevel: p.minimumStockLevel,
        purchasePrice: p.purchasePrice,
        stockValue,
        low
      })
      totalStockValue = round2(totalStockValue + stockValue)
      if (low) lowStockCount += 1
      if (p.currentStock <= 0) outOfStockCount += 1
    }
    return { rows, productCount: rows.length, totalStockValue, lowStockCount, outOfStockCount }
  },

  /**
   * Captured-not-filed GST position: output tax by rate (sales), estimated input tax (purchases),
   * and credit-note / ITC-reversal totals (goods returns). Informational — e-filing stays V2.
   */
  async gst(range: DateRange): Promise<GstSummary> {
    requireAdmin()
    const prisma = getPrisma()
    const [salesRep, purchaseRep] = await Promise.all([this.sales(range), this.purchases(range)])

    let outputTaxableTotal = 0
    let outputCgst = 0
    let outputSgst = 0
    let outputIgst = 0
    for (const r of salesRep.gstByRate) {
      outputTaxableTotal = round2(outputTaxableTotal + r.taxableValue)
      outputCgst = round2(outputCgst + r.cgst)
      outputSgst = round2(outputSgst + r.sgst)
      outputIgst = round2(outputIgst + r.igst)
    }
    const outputTaxTotal = round2(outputCgst + outputSgst + outputIgst)

    // Credit notes RECEIVED on goods returns within the period (createdAt-based).
    const returnWhere: Record<string, unknown> = { creditNoteStatus: 'RECEIVED' }
    if (range?.from && range?.to) {
      returnWhere.createdAt = dateRangeFromInput(range.from, range.to)
    }
    const returns = await prisma.goodsReturn.findMany({ where: returnWhere })
    let creditNoteTotal = 0
    let itcReversedTotal = 0
    for (const g of returns) {
      creditNoteTotal = round2(creditNoteTotal + (g.creditNoteAmount ?? 0))
      itcReversedTotal = round2(itcReversedTotal + (g.itcReversedAmount ?? 0))
    }

    return {
      outputByRate: salesRep.gstByRate,
      outputTaxableTotal,
      outputCgst,
      outputSgst,
      outputIgst,
      outputTaxTotal,
      estimatedInputTax: purchaseRep.estimatedInputTax,
      creditNoteTotal,
      itcReversedTotal,
      netOutputTax: round2(outputTaxTotal - purchaseRep.estimatedInputTax)
    }
  }
}
