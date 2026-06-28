import type { InvoiceDTO, InvoiceLineDTO, SaleInput } from '@shared/dto'
import type { InvoiceStatus, PaymentMode, UnitType } from '@shared/enums'
import { getPrisma } from '../db/client'
import type { Prisma as PrismaClientType, Tx } from '../db/client'
import { recomputeProductStock, writeAudit } from './stockCore'
import { computeLineTax, resolveJurisdiction } from './gst'
import { allocateFefo } from './fefo'
import { ensureSettings } from './settingsService'
import { saleInputSchema } from './validation'
import { createH1EntriesInTx, voidH1EntriesForInvoiceInTx } from './h1Service'
import { requireUserId, requireAdmin } from './authService'
import { dateRangeFromInput } from '../lib/dateRange'
import { round2 } from '@shared/money'
import { InventoryError, NotFoundError } from '../lib/errors'

type Client = PrismaClientType | Tx

interface PlannedLine {
  productId: string
  productName: string
  isScheduleH1: boolean
  hsnCode: string
  unitType: UnitType
  gstRatePercent: number
  mrp: number
  batchId: string
  batchNumber: string
  expiryDate: Date
  quantity: number
  sellingPrice: number
  discountPercent: number
  discount: number
  taxableValue: number
  cgst: number
  sgst: number
  igst: number
  lineTax: number
  lineTotal: number
}

interface SalePlan {
  isInterState: boolean
  customerId: string
  lines: PlannedLine[]
  subtotal: number
  taxableTotal: number
  cgstTotal: number
  sgstTotal: number
  igstTotal: number
  taxTotal: number
  roundOff: number
  grandTotal: number
}

function startOfToday(): Date {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

/**
 * The amount actually paid now, used to derive the credit (unpaid) portion that drives
 * customer outstanding. CASH/UPI/BANK = paid in full; CREDIT = nothing now;
 * MIXED = the explicitly entered amount, clamped to [0, grandTotal].
 */
function effectiveAmountReceived(mode: PaymentMode, entered: number, grandTotal: number): number {
  if (mode === 'CREDIT') return 0
  if (mode === 'MIXED') return round2(Math.min(Math.max(entered, 0), grandTotal))
  return grandTotal
}

/**
 * Builds the FEFO allocation + GST plan for a sale WITHOUT persisting anything.
 * Reject any line whose requested qty exceeds available (non-expired) batch stock.
 */
async function planSale(client: Client, input: SaleInput): Promise<SalePlan> {
  const data = saleInputSchema.parse(input)

  const customer = await client.customer.findUnique({ where: { id: data.customerId } })
  if (!customer) throw new NotFoundError('Customer not found')
  const settings = await ensureSettings(client as Tx)
  // M1: resolve jurisdiction safely (derives from GSTIN; blocks a registered customer with no state).
  const interState = resolveJurisdiction(settings.stateCode, customer.stateCode, customer.gstNumber).isInterState

  const lines: PlannedLine[] = []

  for (const sl of data.lineItems) {
    const product = await client.product.findUnique({ where: { id: sl.productId } })
    if (!product) throw new NotFoundError('Product not found for a line item')

    const batches = await client.batch.findMany({
      where: { productId: sl.productId, quantity: { gt: 0 }, expiryDate: { gte: startOfToday() } },
      orderBy: [{ expiryDate: 'asc' }, { createdAt: 'asc' }]
    })
    // FEFO allocation across batches (pure, unit-tested).
    const { allocations, shortfall } = allocateFefo(batches, sl.quantity)
    if (shortfall > 0) {
      const available = batches.reduce((s, b) => s + b.quantity, 0)
      throw new InventoryError(
        `Insufficient stock for ${product.productName}: need ${sl.quantity}, only ${available} available (non-expired).`
      )
    }

    // Discount is a percentage of the line's gross value; each batch split discounts its own qty.
    const discountPercent = Math.min(Math.max(sl.discountPercent ?? 0, 0), 100)
    allocations.forEach((al) => {
      const gross = round2(al.qty * sl.sellingPrice)
      const allocDiscount = round2((gross * discountPercent) / 100)
      const taxable = round2(gross - allocDiscount)
      const tax = computeLineTax(taxable, product.gstRatePercent, interState)
      lines.push({
        productId: product.id,
        productName: product.productName,
        isScheduleH1: product.isScheduleH1,
        hsnCode: product.hsnCode,
        unitType: product.unitType as UnitType,
        gstRatePercent: product.gstRatePercent,
        mrp: product.mrp,
        batchId: al.batchId,
        batchNumber: al.batchNumber,
        expiryDate: al.expiry,
        quantity: al.qty,
        sellingPrice: sl.sellingPrice,
        discountPercent,
        discount: allocDiscount,
        ...tax
      })
    })
  }

  const taxableTotal = round2(lines.reduce((s, l) => s + l.taxableValue, 0))
  const cgstTotal = round2(lines.reduce((s, l) => s + l.cgst, 0))
  const sgstTotal = round2(lines.reduce((s, l) => s + l.sgst, 0))
  const igstTotal = round2(lines.reduce((s, l) => s + l.igst, 0))
  const taxTotal = round2(cgstTotal + sgstTotal + igstTotal)
  const exact = round2(taxableTotal + taxTotal)
  const grandRounded = Math.round(exact)
  const roundOff = round2(grandRounded - exact)

  return {
    isInterState: interState,
    customerId: customer.id,
    lines,
    subtotal: taxableTotal,
    taxableTotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    taxTotal,
    roundOff,
    grandTotal: grandRounded
  }
}

interface PreviewCustomer {
  name: string
  address: string
  gstNumber: string
  drugLicenseNumber: string
  stateCode: string
  phone: string
}

function planToPreviewDTO(
  plan: SalePlan,
  customer: PreviewCustomer | null,
  paymentMode: PaymentMode,
  amountReceived: number
): InvoiceDTO {
  const lineItems: InvoiceLineDTO[] = plan.lines.map((l, i) => ({
    id: `preview-${i}`,
    productId: l.productId,
    productName: l.productName,
    batchId: l.batchId,
    batchNumber: l.batchNumber,
    expiryDate: l.expiryDate.toISOString(),
    hsnCode: l.hsnCode,
    unitType: l.unitType,
    quantity: l.quantity,
    mrp: l.mrp,
    sellingPrice: l.sellingPrice,
    discountPercent: l.discountPercent,
    discount: l.discount,
    gstRatePercent: l.gstRatePercent,
    taxableValue: l.taxableValue,
    cgst: l.cgst,
    sgst: l.sgst,
    igst: l.igst,
    lineTax: l.lineTax,
    lineTotal: l.lineTotal
  }))
  return {
    id: 'preview',
    invoiceNumber: '(preview)',
    date: new Date().toISOString(),
    customerId: plan.customerId,
    customerName: customer?.name ?? '',
    customerAddress: customer?.address ?? '',
    customerGstNumber: customer?.gstNumber ?? '',
    customerDrugLicenseNumber: customer?.drugLicenseNumber ?? '',
    customerStateCode: customer?.stateCode ?? '',
    customerPhone: customer?.phone ?? '',
    isInterState: plan.isInterState,
    subtotal: plan.subtotal,
    discount: round2(plan.lines.reduce((s, l) => s + l.discount, 0)),
    taxableTotal: plan.taxableTotal,
    cgstTotal: plan.cgstTotal,
    sgstTotal: plan.sgstTotal,
    igstTotal: plan.igstTotal,
    taxTotal: plan.taxTotal,
    roundOff: plan.roundOff,
    grandTotal: plan.grandTotal,
    paymentMode,
    amountReceived: effectiveAmountReceived(paymentMode, amountReceived, plan.grandTotal),
    status: 'ACTIVE',
    cancelledAt: null,
    notes: '',
    lineItems,
    createdAt: new Date().toISOString()
  }
}

async function loadInvoice(id: string, client: Client) {
  return client.invoice.findUnique({
    where: { id },
    include: { customer: true, lineItems: { include: { product: true } } }
  })
}

type InvoiceWithRels = NonNullable<Awaited<ReturnType<typeof loadInvoice>>>

function toInvoiceDTO(inv: InvoiceWithRels): InvoiceDTO {
  return {
    id: inv.id,
    invoiceNumber: inv.invoiceNumber,
    date: inv.date.toISOString(),
    customerId: inv.customerId,
    customerName: inv.customer.name,
    customerAddress: inv.customer.address,
    customerGstNumber: inv.customer.gstNumber,
    customerDrugLicenseNumber: inv.customer.drugLicenseNumber,
    customerStateCode: inv.customer.stateCode,
    customerPhone: inv.customer.phone,
    isInterState: inv.isInterState,
    subtotal: inv.subtotal,
    discount: inv.discount,
    taxableTotal: inv.taxableTotal,
    cgstTotal: inv.cgstTotal,
    sgstTotal: inv.sgstTotal,
    igstTotal: inv.igstTotal,
    taxTotal: inv.taxTotal,
    roundOff: inv.roundOff,
    grandTotal: inv.grandTotal,
    paymentMode: inv.paymentMode as PaymentMode,
    amountReceived: inv.amountReceived,
    status: inv.status as InvoiceStatus,
    cancelledAt: inv.cancelledAt ? inv.cancelledAt.toISOString() : null,
    notes: inv.notes,
    createdAt: inv.createdAt.toISOString(),
    lineItems: inv.lineItems.map((li) => ({
      id: li.id,
      productId: li.productId,
      productName: li.productName,
      batchId: li.batchId,
      batchNumber: li.batchNumber,
      expiryDate: li.expiryDate.toISOString(),
      hsnCode: li.hsnCode,
      unitType: li.unitType as UnitType,
      quantity: li.quantity,
      mrp: li.mrp,
      sellingPrice: li.sellingPrice,
      discountPercent: li.discountPercent,
      discount: li.discount,
      gstRatePercent: li.gstRatePercent,
      taxableValue: li.taxableValue,
      cgst: li.cgst,
      sgst: li.sgst,
      igst: li.igst,
      lineTax: li.lineTax,
      lineTotal: li.lineTotal
    }))
  }
}

export const saleService = {
  async preview(input: SaleInput): Promise<InvoiceDTO> {
    const prisma = getPrisma()
    const data = saleInputSchema.parse(input)
    const plan = await planSale(prisma, data)
    const customer = await prisma.customer.findUnique({ where: { id: plan.customerId } })
    return planToPreviewDTO(plan, customer, data.paymentMode, data.amountReceived)
  },

  /**
   * Atomic sale: FEFO-decrement batches -> recompute stock -> create invoice + lines ->
   * SALE_CREATED audit. Invoice number is generated gaplessly inside this transaction.
   */
  async create(input: SaleInput): Promise<InvoiceDTO> {
    const data = saleInputSchema.parse(input)
    const prisma = getPrisma()

    const id = await prisma.$transaction(async (tx) => {
      const plan = await planSale(tx, data)

      // Gapless invoice number from settings, advanced inside the txn.
      const settings = await ensureSettings(tx)
      const number = settings.invoiceNextNumber
      const invoiceNumber = `${settings.invoicePrefix}${number}`
      await tx.settings.update({
        where: { id: settings.id },
        data: { invoiceNextNumber: number + 1 }
      })

      const received = effectiveAmountReceived(data.paymentMode, data.amountReceived, plan.grandTotal)
      const creditPortion = round2(plan.grandTotal - received)

      const invoice = await tx.invoice.create({
        data: {
          invoiceNumber,
          date: data.date ? new Date(data.date) : new Date(),
          customerId: plan.customerId,
          isInterState: plan.isInterState,
          subtotal: plan.subtotal,
          discount: round2(plan.lines.reduce((s, l) => s + l.discount, 0)),
          taxableTotal: plan.taxableTotal,
          cgstTotal: plan.cgstTotal,
          sgstTotal: plan.sgstTotal,
          igstTotal: plan.igstTotal,
          taxTotal: plan.taxTotal,
          roundOff: plan.roundOff,
          grandTotal: plan.grandTotal,
          paymentMode: data.paymentMode,
          amountReceived: received,
          status: 'ACTIVE',
          notes: data.notes
        }
      })

      // The unpaid (credit) portion adds to the customer's outstanding balance.
      if (creditPortion > 0) {
        await tx.customer.update({
          where: { id: plan.customerId },
          data: { outstandingBalance: { increment: creditPortion } }
        })
      }

      const touched = new Set<string>()
      // Track H1 product supplies (first line id + summed qty) for the statutory register.
      const h1Supply = new Map<string, { productId: string; drugName: string; invoiceLineId: string; quantity: number }>()
      for (const l of plan.lines) {
        const line = await tx.invoiceLineItem.create({
          data: {
            invoiceId: invoice.id,
            productId: l.productId,
            batchId: l.batchId,
            batchNumber: l.batchNumber,
            expiryDate: l.expiryDate,
            productName: l.productName,
            hsnCode: l.hsnCode,
            unitType: l.unitType,
            quantity: l.quantity,
            mrp: l.mrp,
            sellingPrice: l.sellingPrice,
            discountPercent: l.discountPercent,
            discount: l.discount,
            gstRatePercent: l.gstRatePercent,
            taxableValue: l.taxableValue,
            cgst: l.cgst,
            sgst: l.sgst,
            igst: l.igst,
            lineTax: l.lineTax,
            lineTotal: l.lineTotal
          }
        })

        if (l.isScheduleH1) {
          const existing = h1Supply.get(l.productId)
          if (existing) existing.quantity += l.quantity
          else h1Supply.set(l.productId, { productId: l.productId, drugName: l.productName, invoiceLineId: line.id, quantity: l.quantity })
        }

        // FEFO decrement of the exact batch this allocation drew from.
        const batch = await tx.batch.findUnique({ where: { id: l.batchId } })
        if (!batch || batch.quantity < l.quantity) {
          throw new InventoryError('Stock changed during save; please retry the sale.')
        }
        await tx.batch.update({
          where: { id: l.batchId },
          data: { quantity: batch.quantity - l.quantity }
        })
        await writeAudit(tx, {
          productId: l.productId,
          batchId: l.batchId,
          action: 'SALE_CREATED',
          quantityDelta: -l.quantity,
          referenceId: invoice.id,
          referenceType: 'INVOICE',
          note: `${invoiceNumber} batch ${l.batchNumber} -${l.quantity}`
        })
        touched.add(l.productId)
      }

      for (const productId of touched) await recomputeProductStock(tx, productId)

      // Schedule H1: append register rows in the SAME txn; throws (blocks the sale) if details missing.
      if (h1Supply.size > 0) {
        await createH1EntriesInTx(tx, {
          invoiceId: invoice.id,
          supplyDate: invoice.date,
          products: [...h1Supply.values()],
          captures: data.h1Entries,
          createdBy: requireUserId()
        })
      }

      return invoice.id
    })

    return this.get(id)
  },

  async get(id: string): Promise<InvoiceDTO> {
    const inv = await loadInvoice(id, getPrisma())
    if (!inv) throw new NotFoundError('Invoice not found')
    return toInvoiceDTO(inv)
  },

  async list(query?: { search?: string; from?: string; to?: string }): Promise<InvoiceDTO[]> {
    const prisma = getPrisma()
    const where: Record<string, unknown> = {}
    if (query?.from && query?.to) where.date = dateRangeFromInput(query.from, query.to)
    if (query?.search) {
      where.OR = [
        { invoiceNumber: { contains: query.search } },
        { customer: { name: { contains: query.search } } }
      ]
    }
    const rows = await prisma.invoice.findMany({
      where,
      orderBy: { date: 'desc' },
      include: { customer: true, lineItems: { include: { product: true } } }
    })
    return rows.map(toInvoiceDTO)
  },

  /** Atomic cancel: restore exact batch quantities -> recompute -> mark CANCELLED -> audit. */
  async cancel(id: string): Promise<InvoiceDTO> {
    requireAdmin() // workers can create/reprint invoices but never cancel them
    const prisma = getPrisma()
    await prisma.$transaction(async (tx) => {
      const inv = await tx.invoice.findUnique({ where: { id }, include: { lineItems: true } })
      if (!inv) throw new NotFoundError('Invoice not found')
      if (inv.status === 'CANCELLED') return

      const touched = new Set<string>()
      for (const li of inv.lineItems) {
        const batch = await tx.batch.findUnique({ where: { id: li.batchId } })
        if (batch) {
          await tx.batch.update({
            where: { id: batch.id },
            data: { quantity: batch.quantity + li.quantity }
          })
        }
        await writeAudit(tx, {
          productId: li.productId,
          batchId: li.batchId,
          action: 'SALE_CANCELLED',
          quantityDelta: li.quantity,
          referenceId: inv.id,
          referenceType: 'INVOICE',
          note: `Cancel ${inv.invoiceNumber} batch ${li.batchNumber} +${li.quantity}`
        })
        touched.add(li.productId)
      }
      for (const productId of touched) await recomputeProductStock(tx, productId)

      // Reverse the credit portion that this invoice added to the customer's outstanding balance.
      const creditPortion = round2(inv.grandTotal - inv.amountReceived)
      if (creditPortion > 0) {
        await tx.customer.update({
          where: { id: inv.customerId },
          data: { outstandingBalance: { decrement: creditPortion } }
        })
      }

      // Schedule H1: keep the statutory entries (never delete) — append void corrections instead.
      const h1Count = await tx.h1RegisterEntry.count({ where: { invoiceId: inv.id, isCorrection: false } })
      if (h1Count > 0) {
        await voidH1EntriesForInvoiceInTx(tx, inv.id, inv.invoiceNumber, requireUserId())
      }

      await tx.invoice.update({
        where: { id: inv.id },
        data: { status: 'CANCELLED', cancelledAt: new Date() }
      })
    })
    return this.get(id)
  }
}
