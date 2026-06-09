import type { H1CaptureInput, H1RegisterEntryDTO, H1RegisterQuery } from '@shared/dto'
import type { H1RegisterEntry } from '../../src/generated/prisma/client'
import { getPrisma } from '../db/client'
import type { Tx } from '../db/client'
import { dateRangeFromInput } from '../lib/dateRange'
import { h1RegisterQuerySchema } from './validation'
import { ValidationError } from '../lib/errors'

function toH1DTO(e: H1RegisterEntry, invoiceNumber: string): H1RegisterEntryDTO {
  return {
    id: e.id,
    invoiceId: e.invoiceId,
    invoiceNumber,
    invoiceLineId: e.invoiceLineId,
    productId: e.productId,
    drugNameSnapshot: e.drugNameSnapshot,
    quantity: e.quantity,
    supplyDate: e.supplyDate.toISOString(),
    patientName: e.patientName,
    patientAddress: e.patientAddress,
    patientPhone: e.patientPhone,
    prescriberName: e.prescriberName,
    prescriberAddress: e.prescriberAddress,
    prescriberRegNo: e.prescriberRegNo,
    prescriberPhone: e.prescriberPhone,
    prescriptionImagePath: e.prescriptionImagePath,
    createdBy: e.createdBy,
    isCorrection: e.isCorrection,
    correctsEntryId: e.correctsEntryId,
    note: e.note,
    createdAt: e.createdAt.toISOString()
  }
}

interface H1ProductSupply {
  productId: string
  drugName: string
  invoiceLineId: string
  quantity: number
}

/**
 * Create H1 register rows for the Schedule-H1 products on a sale, in the SAME transaction.
 * Throws (blocking the sale) if any H1 product lacks its mandatory capture.
 */
export async function createH1EntriesInTx(
  tx: Tx,
  opts: { invoiceId: string; supplyDate: Date; products: H1ProductSupply[]; captures: H1CaptureInput[]; createdBy: string }
): Promise<void> {
  for (const p of opts.products) {
    const cap = opts.captures.find((c) => c.productId === p.productId)
    if (!cap) {
      throw new ValidationError(`Schedule H1 prescription details are required for ${p.drugName} before this sale can be saved.`)
    }
    await tx.h1RegisterEntry.create({
      data: {
        invoiceId: opts.invoiceId,
        invoiceLineId: p.invoiceLineId,
        productId: p.productId,
        drugNameSnapshot: p.drugName,
        quantity: p.quantity,
        supplyDate: opts.supplyDate,
        patientName: cap.patientName,
        patientAddress: cap.patientAddress ?? '',
        patientPhone: cap.patientPhone ?? '',
        prescriberName: cap.prescriberName,
        prescriberAddress: cap.prescriberAddress ?? '',
        prescriberRegNo: cap.prescriberRegNo ?? '',
        prescriberPhone: cap.prescriberPhone ?? '',
        prescriptionImagePath: cap.prescriptionImagePath ?? null,
        createdBy: opts.createdBy,
        isCorrection: false
      }
    })
  }
}

/**
 * On invoice cancellation, APPEND a correction row for each original H1 entry (never edit/delete
 * the statutory record). Returns the number of corrections written.
 */
export async function voidH1EntriesForInvoiceInTx(tx: Tx, invoiceId: string, invoiceNumber: string, createdBy: string): Promise<number> {
  const originals = await tx.h1RegisterEntry.findMany({ where: { invoiceId, isCorrection: false } })
  for (const o of originals) {
    // Skip if already voided by a prior correction.
    const already = await tx.h1RegisterEntry.findFirst({ where: { correctsEntryId: o.id } })
    if (already) continue
    await tx.h1RegisterEntry.create({
      data: {
        invoiceId: o.invoiceId,
        invoiceLineId: o.invoiceLineId,
        productId: o.productId,
        drugNameSnapshot: o.drugNameSnapshot,
        quantity: o.quantity,
        supplyDate: o.supplyDate,
        patientName: o.patientName,
        patientAddress: o.patientAddress,
        patientPhone: o.patientPhone,
        prescriberName: o.prescriberName,
        prescriberAddress: o.prescriberAddress,
        prescriberRegNo: o.prescriberRegNo,
        prescriberPhone: o.prescriberPhone,
        prescriptionImagePath: o.prescriptionImagePath,
        createdBy,
        isCorrection: true,
        correctsEntryId: o.id,
        note: `VOIDED — invoice ${invoiceNumber} cancelled`
      }
    })
  }
  return originals.length
}

export const h1Service = {
  async list(query: H1RegisterQuery = {}): Promise<H1RegisterEntryDTO[]> {
    const q = h1RegisterQuerySchema.parse(query)
    const prisma = getPrisma()
    const where: Record<string, unknown> = {}
    if (q.from && q.to) where.supplyDate = dateRangeFromInput(q.from, q.to)
    if (q.patient) where.patientName = { contains: q.patient }
    if (q.prescriber) where.prescriberName = { contains: q.prescriber }
    if (q.drug) where.drugNameSnapshot = { contains: q.drug }

    const rows = await prisma.h1RegisterEntry.findMany({ where, orderBy: { supplyDate: 'desc' } })
    if (rows.length === 0) return []

    const invoiceIds = [...new Set(rows.map((r) => r.invoiceId))]
    const invoices = await prisma.invoice.findMany({ where: { id: { in: invoiceIds } }, select: { id: true, invoiceNumber: true } })
    const numberById = new Map(invoices.map((i) => [i.id, i.invoiceNumber]))
    return rows.map((r) => toH1DTO(r, numberById.get(r.invoiceId) ?? ''))
  }
}
