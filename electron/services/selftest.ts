// In-Electron correctness self-test against the REAL database (run with MEDAGENCY_SELFTEST=1).
// Exercises the transactional invariants end-to-end: FEFO deduction, audit, cancel-restore,
// no-negative. Prints PASS/FAIL lines. Never runs in normal launches.
import { app } from 'electron'
import AdmZip from 'adm-zip'
import { existsSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { getPrisma } from '../db/client'
import { saleService } from './saleService'
import { authService, getCurrentUserId, getCurrentUser, requireUserId, revalidateSession } from './authService'
import { attachmentService } from './attachmentService'
import { registerExportService } from './registerExportService'
import { backupService } from './backupService'
import { goodsReturnService } from './goodsReturnService'
import { fridgeService } from './fridgeService'
import { damageService } from './damageService'
import { expenseService } from './expenseService'
import { cashRegisterService } from './cashRegisterService'
import { homeDeliveryService } from './homeDeliveryService'
import { complaintService } from './complaintService'
import { missedSaleService } from './missedSaleService'
import { reportService } from './reportService'
import { userService } from './userService'
import { importService } from './importService'
import { batchHistoryService } from './batchHistoryService'
import { settingsService } from './settingsService'
import { productService } from './productService'
import { purchaseService } from './purchaseService'
import { securityEventService } from './securityEventService'
import { integrityService } from './integrityService'
import { isChannelAllowed } from '@shared/permissions'
import { recomputeProductStock, reconcileStock } from './stockCore'
import { getAttachmentsDir } from '../db/paths'
import { isSelfTestUserDataIsolated } from '../lib/selftestGuard'
import { round2 } from '@shared/money'
import bcrypt from 'bcryptjs'

// On Windows the Electron main-process console is not attached to the launching terminal,
// so mirror every line to a file (project root + userData) that the runner can read.
const LOG_LINES: string[] = []
function log(line: string): void {
  console.log(line)
  LOG_LINES.push(line)
}

function flushLog(): void {
  const body = LOG_LINES.join('\n') + '\n'
  for (const dir of [process.cwd(), app.getPath('userData')]) {
    try { writeFileSync(join(dir, 'selftest-result.log'), body, 'utf8') } catch { /* best effort */ }
  }
}

function assert(cond: boolean, label: string): boolean {
  log(`[selftest] ${cond ? 'PASS' : 'FAIL'} — ${label}`)
  return cond
}

// 1x1 transparent PNG — a valid image for the attachment demonstration.
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAen63NgAAAAASUVORK5CYII=',
  'base64'
)

/** M11 demonstration: refrigerator temp log — AM/PM, range auto-flag, mandatory excursion action. */
async function runM11Demos(): Promise<boolean> {
  const prisma = getPrisma()
  let ok = true
  log('[selftest] --- Milestone 11 (Refrigerator temperature log) demonstrations ---')

  const u = `selftest_fr_${Date.now()}`
  await prisma.user.create({ data: { username: u, passwordHash: bcrypt.hashSync('p', 10), role: 'ADMIN', mustChangePassword: false } })
  await authService.login({ username: u, password: 'p' })

  const unit = await fridgeService.createUnit({ name: `Selftest Fridge ${Date.now()}`, minTempC: 2, maxTempC: 8 })

  const status0 = await fridgeService.todayStatus()
  const s0 = status0.units.find((x) => x.unitId === unit.id)
  ok = assert(!!s0 && !s0.amDone && !s0.pmDone, 'fridge: new unit shows AM & PM readings due today') && ok

  // AM in-range reading.
  const am = await fridgeService.logTemp({ fridgeUnitId: unit.id, slot: 'AM', currentTempC: 5, minTempC: 3, maxTempC: 7 })
  ok = assert(am.withinRange === true, 'fridge: in-range AM reading flagged within range') && ok
  const status1 = await fridgeService.todayStatus()
  ok = assert(!!status1.units.find((x) => x.unitId === unit.id)?.amDone, 'fridge: AM marked done after logging') && ok

  // PM out-of-range WITHOUT action -> blocked.
  let blocked = false
  try { await fridgeService.logTemp({ fridgeUnitId: unit.id, slot: 'PM', currentTempC: 11, minTempC: 9, maxTempC: 12 }) } catch { blocked = true }
  ok = assert(blocked, 'fridge: out-of-range reading requires an excursion action') && ok

  // PM out-of-range WITH action -> recorded as an excursion.
  const pm = await fridgeService.logTemp({ fridgeUnitId: unit.id, slot: 'PM', currentTempC: 11, minTempC: 9, maxTempC: 12, excursionAction: 'moved stock to backup fridge' })
  ok = assert(pm.withinRange === false && pm.excursionAction.length > 0, 'fridge: excursion recorded with action taken') && ok

  const logs = await fridgeService.listLogs({ fridgeUnitId: unit.id })
  ok = assert(logs.length === 2, 'fridge: both readings appear in the log') && ok

  // Cleanup (logs reference the unit; delete logs first).
  await prisma.fridgeTempLog.deleteMany({ where: { fridgeUnitId: unit.id } })
  await prisma.fridgeUnit.delete({ where: { id: unit.id } })
  authService.logout()
  await prisma.user.deleteMany({ where: { username: u } })
  return ok
}

/** M10 demonstration: expiry/goods-return removes stock atomically + audited, with credit-note follow-up. */
async function runM10Demos(): Promise<boolean> {
  const prisma = getPrisma()
  let ok = true
  log('[selftest] --- Milestone 10 (Expiry / Goods-return) demonstrations ---')

  const u = `selftest_gr_${Date.now()}`
  await prisma.user.create({ data: { username: u, passwordHash: bcrypt.hashSync('p', 10), role: 'ADMIN', mustChangePassword: false } })
  await authService.login({ username: u, password: 'p' })

  const product = await prisma.product.findUniqueOrThrow({ where: { productCode: 'AMOX250' } })
  const batch = await prisma.batch.findFirstOrThrow({ where: { productId: product.id } })
  const supplier = await prisma.supplier.findFirstOrThrow()
  const stockBefore = product.currentStock
  const batchQtyBefore = batch.quantity

  // 1) Return 5 units to supplier -> stock down 5, EXPIRY_RETURN audit, GoodsReturn AWAITING a credit note.
  const gr = await goodsReturnService.create({ type: 'RETURN_TO_SUPPLIER', batchId: batch.id, quantity: 5, supplierId: supplier.id, reason: 'near expiry' })
  const afterStock = (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).currentStock
  ok = assert(afterStock === stockBefore - 5, `goods-return: stock ${stockBefore} -> ${afterStock} after returning 5`) && ok
  const grAudit = await prisma.inventoryAuditLog.count({ where: { referenceId: gr.id, action: 'EXPIRY_RETURN' } })
  ok = assert(grAudit === 1, 'goods-return: EXPIRY_RETURN audit row written') && ok
  ok = assert(gr.creditNoteStatus === 'AWAITING', 'goods-return: supplier return awaits a credit note') && ok
  ok = assert(gr.costValue > 0, 'goods-return: loss cost value recorded') && ok

  // 2) Cannot remove more than the batch holds (no negative stock).
  let threw = false
  try { await goodsReturnService.create({ type: 'WRITE_OFF', batchId: batch.id, quantity: 999999 }) } catch { threw = true }
  ok = assert(threw, 'goods-return: over-removal rejected (no negative stock)') && ok

  // 3) Record the credit note -> status RECEIVED, amount + ITC reversal captured; report reflects recovery.
  const updated = await goodsReturnService.attachCreditNote(gr.id, { creditNoteRef: 'CN-TEST-1', creditNoteDate: new Date().toISOString().slice(0, 10), creditNoteAmount: gr.costValue, itcReversedAmount: 1.5 })
  ok = assert(updated.creditNoteStatus === 'RECEIVED' && updated.creditNoteRef === 'CN-TEST-1', 'goods-return: credit note recorded (status RECEIVED)') && ok
  const report = await goodsReturnService.report()
  ok = assert(report.totalLost >= gr.costValue && report.totalRecovered >= gr.costValue, 'goods-return: report aggregates lost + recovered value') && ok

  // Cleanup: restore batch qty + cache, remove the test rows (keeps the dev DB stable across runs).
  await prisma.goodsReturn.delete({ where: { id: gr.id } })
  await prisma.inventoryAuditLog.deleteMany({ where: { referenceId: gr.id, action: 'EXPIRY_RETURN' } })
  await prisma.batch.update({ where: { id: batch.id }, data: { quantity: batchQtyBefore } })
  await prisma.$transaction((tx) => recomputeProductStock(tx, product.id))
  authService.logout()
  await prisma.user.deleteMany({ where: { username: u } })
  return ok
}

/** M12 demonstration: damage register writes off stock atomically + audited; never negative; append-only. */
async function runM12Demos(): Promise<boolean> {
  const prisma = getPrisma()
  let ok = true
  log('[selftest] --- Milestone 12 (Damage register) demonstrations ---')

  const u = `selftest_dmg_${Date.now()}`
  await prisma.user.create({ data: { username: u, passwordHash: bcrypt.hashSync('p', 10), role: 'ADMIN', mustChangePassword: false } })
  await authService.login({ username: u, password: 'p' })

  const product = await prisma.product.findUniqueOrThrow({ where: { productCode: 'AMOX250' } })
  const batch = await prisma.batch.findFirstOrThrow({ where: { productId: product.id } })
  const stockBefore = product.currentStock
  const batchQtyBefore = batch.quantity

  // 1) Write off 3 damaged units -> stock down 3, DAMAGE_WRITEOFF audit, shrinkage value recorded.
  const dmg = await damageService.create({ batchId: batch.id, quantity: 3, reason: 'BROKEN', notes: 'crushed in transit' })
  const afterStock = (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).currentStock
  ok = assert(afterStock === stockBefore - 3, `damage: stock ${stockBefore} -> ${afterStock} after writing off 3`) && ok
  const dmgAudit = await prisma.inventoryAuditLog.count({ where: { referenceId: dmg.id, action: 'DAMAGE_WRITEOFF' } })
  ok = assert(dmgAudit === 1, 'damage: DAMAGE_WRITEOFF audit row written') && ok
  ok = assert(dmg.costValue > 0, 'damage: shrinkage cost value recorded') && ok

  // 2) Cannot write off more than the batch holds (no negative stock).
  let threw = false
  try { await damageService.create({ batchId: batch.id, quantity: 999999, reason: 'OTHER' }) } catch { threw = true }
  ok = assert(threw, 'damage: over-write-off rejected (no negative stock)') && ok
  const afterReject = (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).currentStock
  ok = assert(afterReject === stockBefore - 3, 'damage: stock unchanged after rejected over-write-off') && ok

  // 3) Report aggregates the shrinkage value + units lost.
  const report = await damageService.report()
  ok = assert(report.totalUnitsLost >= 3 && report.totalShrinkageValue >= dmg.costValue, 'damage: report aggregates units + shrinkage value') && ok

  // Cleanup: restore batch qty + cache, remove the test rows (keeps the dev DB stable across runs).
  await prisma.damageEntry.delete({ where: { id: dmg.id } })
  await prisma.inventoryAuditLog.deleteMany({ where: { referenceId: dmg.id, action: 'DAMAGE_WRITEOFF' } })
  await prisma.batch.update({ where: { id: batch.id }, data: { quantity: batchQtyBefore } })
  await prisma.$transaction((tx) => recomputeProductStock(tx, product.id))
  authService.logout()
  await prisma.user.deleteMany({ where: { username: u } })
  return ok
}

/** M15 demonstration: reports hub aggregations + GST summary + reconcileStock integrity. */
async function runM15Demos(): Promise<boolean> {
  const prisma = getPrisma()
  let ok = true
  log('[selftest] --- Milestone 15 (Reports hub + GST summary) demonstrations ---')

  const u = `selftest_rep_${Date.now()}`
  await prisma.user.create({ data: { username: u, passwordHash: bcrypt.hashSync('p', 10), role: 'ADMIN', mustChangePassword: false } })
  await authService.login({ username: u, password: 'p' })

  const testDate = '2099-04-20'
  const d0 = new Date(testDate)
  const tStart = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate(), 0, 0, 0, 0)
  const tEnd = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate(), 23, 59, 59, 999)

  // Idempotent purge of any stale invoices on the test day.
  const stale = await prisma.invoice.findMany({ where: { date: { gte: tStart, lte: tEnd } } })
  for (const s of stale) {
    if (s.status === 'ACTIVE') { try { await saleService.cancel(s.id) } catch { /* best effort */ } }
    await prisma.h1RegisterEntry.deleteMany({ where: { invoiceId: s.id } })
    await prisma.inventoryAuditLog.deleteMany({ where: { referenceId: s.id } })
    await prisma.invoiceLineItem.deleteMany({ where: { invoiceId: s.id } })
    await prisma.invoice.delete({ where: { id: s.id } })
  }

  const customer = await prisma.customer.findFirstOrThrow({ where: { name: 'Walk-in Customer' } })
  const product = await prisma.product.findUniqueOrThrow({ where: { productCode: 'PARA500' } })
  const stockBefore = product.currentStock
  const inv = await saleService.create({
    customerId: customer.id,
    date: `${testDate}T10:00:00.000Z`,
    paymentMode: 'CASH',
    lineItems: [{ productId: product.id, quantity: 4, sellingPrice: product.sellingPrice, discountPercent: 0 }]
  })

  const range = { from: tStart.toISOString(), to: tEnd.toISOString() }

  // A) Sales report picks up the invoice with positive tax + a GST-by-rate breakdown.
  const sales = await reportService.sales(range)
  ok = assert(sales.invoiceCount === 1 && Math.abs(sales.grandTotal - inv.grandTotal) < 0.01, 'report: sales totals match the invoice') && ok
  ok = assert(sales.taxTotal > 0 && sales.gstByRate.length >= 1, 'report: sales output-tax-by-rate populated') && ok

  // B) GST summary output tax equals the sale's tax; net = output − estimated input.
  const gst = await reportService.gst(range)
  ok = assert(Math.abs(gst.outputTaxTotal - inv.taxTotal) < 0.01, 'report: GST output tax total equals invoice tax') && ok
  ok = assert(Math.abs(gst.netOutputTax - round2(gst.outputTaxTotal - gst.estimatedInputTax)) < 0.01, 'report: net output tax = output − estimated input') && ok

  // C) Inventory report rows sum to the reported total stock value.
  const invRep = await reportService.inventory()
  const sumStockValue = round2(invRep.rows.reduce((s, r) => s + r.stockValue, 0))
  ok = assert(Math.abs(sumStockValue - invRep.totalStockValue) < 0.01, 'report: inventory rows sum to total stock value') && ok

  // D) reconcileStock leaves currentStock == SUM(batch.quantity) (unaffected by sales/returns/damage).
  await reconcileStock()
  const batchSum = (await prisma.batch.aggregate({ _sum: { quantity: true }, where: { productId: product.id } }))._sum.quantity ?? 0
  const reconciled = (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).currentStock
  ok = assert(reconciled === batchSum, 'report: reconcileStock rebuilds currentStock from batch sum') && ok

  // Cleanup: cancel the sale (restores stock) + hard-remove the selftest invoice rows.
  await saleService.cancel(inv.id)
  const afterRestore = (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).currentStock
  ok = assert(afterRestore === stockBefore, 'report: selftest sale cancelled — PARA500 stock restored') && ok
  await prisma.inventoryAuditLog.deleteMany({ where: { referenceId: inv.id } })
  await prisma.invoiceLineItem.deleteMany({ where: { invoiceId: inv.id } })
  await prisma.invoice.delete({ where: { id: inv.id } })
  authService.logout()
  await prisma.user.deleteMany({ where: { username: u } })
  return ok
}

/** M14 demonstration: home delivery lifecycle, complaint resolve gate, missed-sale most-missed report. */
async function runM14Demos(): Promise<boolean> {
  const prisma = getPrisma()
  let ok = true
  log('[selftest] --- Milestone 14 (Home delivery + Complaint + Missed sales) demonstrations ---')

  const u = `selftest_ops_${Date.now()}`
  await prisma.user.create({ data: { username: u, passwordHash: bcrypt.hashSync('p', 10), role: 'ADMIN', mustChangePassword: false } })
  const me = await authService.login({ username: u, password: 'p' })

  // A) HOME DELIVERY -------------------------------------------------------
  const del = await homeDeliveryService.create({ customerName: 'Selftest Recipient', address: '12 Test Road', phone: '99999 22222', charge: 30 })
  ok = assert(del.status === 'PENDING' && del.createdBy === me.id, 'delivery: created PENDING + stamped createdBy') && ok

  let failBlocked = false
  try { await homeDeliveryService.updateStatus(del.id, { status: 'FAILED' }) } catch { failBlocked = true }
  ok = assert(failBlocked, 'delivery: FAILED requires a reason') && ok

  const delivered = await homeDeliveryService.updateStatus(del.id, { status: 'DELIVERED' })
  ok = assert(delivered.status === 'DELIVERED' && delivered.deliveredAt !== null && delivered.dispatchedAt !== null, 'delivery: DELIVERED stamps dispatchedAt + deliveredAt') && ok

  // B) COMPLAINT -----------------------------------------------------------
  const comp = await complaintService.create({ type: 'PRODUCT_QUALITY', customerName: 'Selftest Cust', description: 'Strip torn' })
  ok = assert(comp.status === 'OPEN' && comp.createdBy === me.id, 'complaint: created OPEN + stamped createdBy') && ok

  let resolveBlocked = false
  try { await complaintService.setStatus(comp.id, { status: 'RESOLVED' }) } catch { resolveBlocked = true }
  ok = assert(resolveBlocked, 'complaint: RESOLVED requires a resolution note') && ok

  const resolved = await complaintService.setStatus(comp.id, { status: 'RESOLVED', resolution: 'Replaced strip', handledBy: 'Staff' })
  ok = assert(resolved.status === 'RESOLVED' && resolved.resolvedAt !== null, 'complaint: RESOLVED stamps resolvedAt') && ok

  // C) MISSED SALES --------------------------------------------------------
  const m1 = await missedSaleService.create({ productText: 'Azithromycin', strength: '500 mg', quantity: 2, reason: 'OUT_OF_STOCK' })
  const m2 = await missedSaleService.create({ productText: 'azithromycin', strength: '500 MG', quantity: 3, reason: 'OUT_OF_STOCK' })
  const m3 = await missedSaleService.create({ productText: 'Pantoprazole', strength: '40 mg', quantity: 1, reason: 'NOT_STOCKED' })
  const msReport = await missedSaleService.report()
  const top = msReport.rows[0]
  ok = assert(top.productText.toLowerCase() === 'azithromycin' && top.occurrences === 2 && top.unitsMissed === 5, 'missed-sale: most-missed groups case-insensitively (2× / 5 units)') && ok
  ok = assert(msReport.openCount >= 3, 'missed-sale: report counts open follow-ups') && ok

  const ordered = await missedSaleService.setStatus(m1.id, { status: 'ORDERED' })
  ok = assert(ordered.status === 'ORDERED', 'missed-sale: status advances to ORDERED (purchase suggested)') && ok

  // Cleanup.
  await prisma.homeDelivery.deleteMany({ where: { id: del.id } })
  await prisma.complaint.deleteMany({ where: { id: comp.id } })
  await prisma.missedSale.deleteMany({ where: { id: { in: [m1.id, m2.id, m3.id] } } })
  authService.logout()
  await prisma.user.delete({ where: { id: me.id } })
  return ok
}

/** M13 demonstration: expense ledger + daily cash register auto totals, close-lock, reopen-correction. */
async function runM13Demos(): Promise<boolean> {
  const prisma = getPrisma()
  let ok = true
  log('[selftest] --- Milestone 13 (Expenses + Daily cash register) demonstrations ---')

  const u = `selftest_cash_${Date.now()}`
  await prisma.user.create({ data: { username: u, passwordHash: bcrypt.hashSync('p', 10), role: 'ADMIN', mustChangePassword: false } })
  const me = await authService.login({ username: u, password: 'p' })

  // A dedicated far-future day so the auto totals are deterministic (no real invoices/expenses there).
  const testDate = '2099-03-15'
  const d0 = new Date(testDate)
  const tStart = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate(), 0, 0, 0, 0)
  const tEnd = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate(), 23, 59, 59, 999)
  const tMid = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate(), 12, 0, 0, 0)

  // Defensive purge: a previously interrupted run may have left rows on the test day. Make the
  // demo idempotent — cancel any stale invoice (restores stock), then remove all test-day rows.
  const stale = await prisma.invoice.findMany({ where: { date: { gte: tStart, lte: tEnd } } })
  for (const s of stale) {
    if (s.status === 'ACTIVE') { try { await saleService.cancel(s.id) } catch { /* best effort */ } }
    await prisma.h1RegisterEntry.deleteMany({ where: { invoiceId: s.id } })
    await prisma.inventoryAuditLog.deleteMany({ where: { referenceId: s.id } })
    await prisma.invoiceLineItem.deleteMany({ where: { invoiceId: s.id } })
    await prisma.invoice.delete({ where: { id: s.id } })
  }
  await prisma.expense.deleteMany({ where: { date: { gte: tStart, lte: tEnd } } })
  await prisma.cashRegisterDay.deleteMany({ where: { date: tMid } })

  // 1) Expenses — CASH + UPI; report aggregates; createdBy stamped.
  const cashExp = await expenseService.create({ date: testDate, category: 'RENT', description: 'Selftest rent', amount: 5000, paymentMode: 'CASH', isRecurring: true })
  const upiExp = await expenseService.create({ date: testDate, category: 'INTERNET', description: 'Selftest net', amount: 800, paymentMode: 'UPI' })
  ok = assert(cashExp.createdBy === me.id, 'expense: entry stamped with createdBy (signed-in user)') && ok
  const expReport = await expenseService.report({ from: `${testDate}T00:00:00.000Z`, to: `${testDate}T23:59:59.999Z` })
  ok = assert(expReport.totalAmount === 5800 && expReport.totalCount === 2, 'expense: report aggregates total spend + count') && ok
  ok = assert(expReport.recurringCount === 1, 'expense: report counts recurring items') && ok

  // 2) A CASH sale dated on the test day so the cash register picks up cash sales.
  const customer = await prisma.customer.findFirstOrThrow({ where: { name: 'Walk-in Customer' } })
  const product = await prisma.product.findUniqueOrThrow({ where: { productCode: 'PARA500' } })
  const stockBefore = product.currentStock
  const inv = await saleService.create({
    customerId: customer.id,
    date: `${testDate}T10:00:00.000Z`,
    paymentMode: 'CASH',
    lineItems: [{ productId: product.id, quantity: 2, sellingPrice: product.sellingPrice, discountPercent: 0 }]
  })

  // 3) getDay reflects the live auto totals (cash sales = invoice received; cash expenses = the CASH expense only).
  const draft = await cashRegisterService.getDay(testDate)
  ok = assert(Math.abs(draft.cashSalesTotal - inv.amountReceived) < 0.01, 'cash: auto cash-sales total picks up the CASH invoice') && ok
  ok = assert(draft.cashExpensesTotal === 5000, 'cash: auto cash-expenses total excludes the UPI expense') && ok
  ok = assert(draft.id === null && draft.status === 'OPEN', 'cash: a fresh day is an OPEN draft (not yet persisted)') && ok

  // 4) Save with a counted close that exactly matches expected -> variance 0.
  // Opening is comfortably above the cash expense so the expected close stays positive.
  const opening = 10000
  const expectedClose = round2(opening + draft.cashSalesTotal - draft.cashExpensesTotal)
  const saved = await cashRegisterService.save({ date: testDate, openingCash: opening, actualClosing: expectedClose, otherInflow: 0, otherOutflow: 0 })
  ok = assert(saved.id !== null && saved.expectedClosing === expectedClose, 'cash: saved day computes expected closing from opening + auto totals') && ok
  ok = assert(saved.variance === 0, 'cash: matching counted cash gives zero variance') && ok

  // 5) Close locks the day; further edits are rejected.
  const closed = await cashRegisterService.close(testDate)
  ok = assert(closed.status === 'CLOSED' && closed.closedAt !== null, 'cash: close locks the day (CLOSED + closedAt)') && ok
  let editBlocked = false
  try { await cashRegisterService.save({ date: testDate, openingCash: 9999, actualClosing: 0 }) } catch { editBlocked = true }
  ok = assert(editBlocked, 'cash: a closed day rejects edits (locked)') && ok

  // 6) Reopen appends a stamped correction note (append-only trail) and reverts to OPEN.
  const reopened = await cashRegisterService.reopen(testDate)
  ok = assert(reopened.status === 'OPEN' && reopened.notes.includes('[Reopened'), 'cash: reopen appends a stamped correction note') && ok

  // Cleanup: cancel the sale (restores stock), then hard-remove the selftest rows to keep the dev DB stable.
  await saleService.cancel(inv.id)
  const afterRestore = (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).currentStock
  ok = assert(afterRestore === stockBefore, 'cash: selftest sale cancelled — PARA500 stock restored') && ok
  await prisma.inventoryAuditLog.deleteMany({ where: { referenceId: inv.id } })
  await prisma.invoiceLineItem.deleteMany({ where: { invoiceId: inv.id } })
  await prisma.invoice.delete({ where: { id: inv.id } })
  await prisma.cashRegisterDay.deleteMany({ where: { date: tMid } })
  await prisma.expense.deleteMany({ where: { id: { in: [cashExp.id, upiExp.id] } } })
  authService.logout()
  await prisma.user.delete({ where: { id: me.id } })
  return ok
}

/** M9 demonstration: Schedule H1 capture is mandatory at billing, written in-txn, retained on cancel. */
async function runM9Demos(): Promise<boolean> {
  const prisma = getPrisma()
  let ok = true
  log('[selftest] --- Milestone 9 (Schedule H1) demonstrations ---')

  const customer = await prisma.customer.findFirstOrThrow({ where: { name: 'Walk-in Customer' } })
  const product = await prisma.product.findUniqueOrThrow({ where: { productCode: 'CETZ10' } })

  // Sign in (H1 entries require an attributed user) and flag the product as Schedule H1.
  const u = `selftest_h1_${Date.now()}`
  await prisma.user.create({ data: { username: u, passwordHash: bcrypt.hashSync('p', 10), role: 'ADMIN', mustChangePassword: false } })
  const me = await authService.login({ username: u, password: 'p' })
  await prisma.product.update({ where: { id: product.id }, data: { isScheduleH1: true } })

  const stockBefore = (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).currentStock

  // 1) Selling an H1 product WITHOUT capture is blocked, and the txn rolls back (no stock change).
  let blocked = false
  try {
    await saleService.create({ customerId: customer.id, lineItems: [{ productId: product.id, quantity: 2, sellingPrice: product.sellingPrice, discountPercent: 0 }] })
  } catch { blocked = true }
  ok = assert(blocked, 'H1: sale blocked when prescription details are missing') && ok
  const stockAfterBlock = (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).currentStock
  ok = assert(stockAfterBlock === stockBefore, 'H1: blocked sale rolled back (stock unchanged)') && ok

  // 2) Selling WITH capture creates a linked H1 register row in the same txn, attributed to the user.
  const inv = await saleService.create({
    customerId: customer.id,
    lineItems: [{ productId: product.id, quantity: 2, sellingPrice: product.sellingPrice, discountPercent: 0 }],
    h1Entries: [{ productId: product.id, patientName: 'Asha Rao', patientPhone: '99999 11111', prescriberName: 'K. Iyer', prescriberRegNo: 'MH-12345' }]
  })
  const entry = await prisma.h1RegisterEntry.findFirst({ where: { invoiceId: inv.id, isCorrection: false } })
  ok = assert(!!entry && entry.patientName === 'Asha Rao' && entry.quantity === 2, 'H1: register entry created and linked to the invoice') && ok
  ok = assert(entry?.createdBy === me.id, 'H1: entry stamped with createdBy (the signed-in user)') && ok

  // 3) Cancelling the invoice keeps the original entry and APPENDS a void correction.
  await saleService.cancel(inv.id)
  const originals = await prisma.h1RegisterEntry.count({ where: { invoiceId: inv.id, isCorrection: false } })
  const corrections = await prisma.h1RegisterEntry.count({ where: { invoiceId: inv.id, isCorrection: true, correctsEntryId: entry?.id } })
  ok = assert(originals === 1, 'H1: original entry retained after cancel (never deleted)') && ok
  ok = assert(corrections === 1, 'H1: cancel appended a linked void correction') && ok

  // Cleanup: revert flag, sign out, remove temp user.
  await prisma.product.update({ where: { id: product.id }, data: { isScheduleH1: false } })
  authService.logout()
  await prisma.user.delete({ where: { id: me.id } })
  return ok
}

/** M8 foundations demonstration: auth gate, createdBy plumbing, attachments+backup, shared export. */
async function runM8Demos(): Promise<boolean> {
  const prisma = getPrisma()
  let ok = true
  log('[selftest] --- Milestone 8 demonstrations ---')

  // A) AUTH GATE -----------------------------------------------------------
  ok = assert((await prisma.user.count()) >= 1, 'auth: admin user bootstrapped (login gate has an account)') && ok

  // Throwaway user so we never mutate the real admin credentials.
  const tempUsername = `selftest_${Date.now()}`
  await prisma.user.create({
    data: { username: tempUsername, passwordHash: bcrypt.hashSync('initpass', 10), role: 'ADMIN', mustChangePassword: true }
  })

  let loginThrew = false
  try { await authService.login({ username: tempUsername, password: 'wrong' }) } catch { loginThrew = true }
  ok = assert(loginThrew, 'auth: wrong password rejected') && ok

  const loggedIn = await authService.login({ username: tempUsername, password: 'initpass' })
  ok = assert(loggedIn.username === tempUsername, 'auth: correct password signs in') && ok
  ok = assert(loggedIn.mustChangePassword === true, 'auth: new account is flagged mustChangePassword (forces change screen)') && ok

  // B) createdBy ATTRIBUTION ----------------------------------------------
  ok = assert(getCurrentUserId() === loggedIn.id, 'createdBy: getCurrentUserId() returns the signed-in user id') && ok
  ok = assert(requireUserId() === loggedIn.id, 'createdBy: requireUserId() returns id while signed in') && ok

  await authService.changePassword({ currentPassword: 'initpass', newPassword: 'newpass1' })
  const afterPw = await prisma.user.findUniqueOrThrow({ where: { id: loggedIn.id } })
  ok = assert(afterPw.mustChangePassword === false, 'auth: change-password clears mustChangePassword') && ok

  authService.logout()
  ok = assert(getCurrentUserId() === null, 'auth: logout clears the session') && ok
  let requireThrew = false
  try { requireUserId() } catch { requireThrew = true }
  ok = assert(requireThrew, 'createdBy: requireUserId() throws when signed out (entries cannot be unattributed)') && ok

  // C) ATTACHMENTS + BACKUP ROUND-TRIP ------------------------------------
  const tmp = mkdtempSync(join(tmpdir(), 'medagency-demo-'))
  const srcImg = join(tmp, 'damage-photo.png')
  writeFileSync(srcImg, TINY_PNG)
  const saved = attachmentService.saveFromPath('damage', srcImg)
  const storedAbs = join(getAttachmentsDir(), saved.relativePath)
  ok = assert(existsSync(storedAbs), `attachments: file stored under userData/attachments (${saved.relativePath})`) && ok

  const { path: zipPath } = await backupService.create()
  const entries = new AdmZip(zipPath).getEntries().map((e) => e.entryName)
  const hasDbInZip = entries.some((n) => n.endsWith('medagency.db'))
  const hasAttachmentInZip = entries.some((n) => n === `attachments/${saved.relativePath}`)
  ok = assert(hasDbInZip, 'backup: DB file included in the backup zip') && ok
  ok = assert(hasAttachmentInZip, 'backup: attachment included in the backup zip') && ok

  // Delete the stored file, restore, and confirm it comes back (round-trip).
  // Restore is admin-gated (M16), so sign back in as the throwaway admin first.
  unlinkSync(storedAbs)
  await authService.login({ username: tempUsername, password: 'newpass1' })
  await backupService.restore(zipPath)
  authService.logout()
  ok = assert(existsSync(storedAbs), 'backup: restore round-trips the attachment back to disk') && ok

  // D) SHARED EXPORT SERVICE ----------------------------------------------
  const csv = await registerExportService.export({
    title: 'Demo Register',
    columns: [{ header: 'Name' }, { header: 'Qty', align: 'right' }],
    rows: [['Paracetamol', 240], ['Amoxicillin', 120]],
    format: 'csv',
    fileBaseName: 'demo-register'
  })
  ok = assert(existsSync(csv.path) && readFileSync(csv.path, 'utf8').includes('Paracetamol'), 'export: CSV written with data') && ok

  const pdf = await registerExportService.export({
    title: 'Demo Register',
    columns: [{ header: 'Name' }, { header: 'Qty', align: 'right' }],
    rows: [['Paracetamol', 240]],
    format: 'pdf',
    fileBaseName: 'demo-register'
  })
  ok = assert(existsSync(pdf.path) && readFileSync(pdf.path).length > 500, 'export: PDF rendered locally (no network)') && ok

  // Cleanup throwaway user + temp dir (attachments/exports/backups are left for inspection).
  await prisma.user.delete({ where: { id: loggedIn.id } })
  rmSync(tmp, { recursive: true, force: true })

  return ok
}

/** Detect that an async call threw (optionally with a specific AppError code). */
async function expectThrow(fn: () => Promise<unknown>, code?: string): Promise<boolean> {
  try {
    await fn()
    return false
  } catch (e) {
    if (!code) return true
    return (e as { code?: string }).code === code
  }
}

/**
 * M16 demonstrations: RBAC (channel gate + service guards), user management rules, all-or-nothing
 * import, batch-history trace, and a compact end-to-end production-validation scenario.
 */
async function runM16Demos(): Promise<boolean> {
  const prisma = getPrisma()
  let ok = true
  log('[selftest] --- Milestone 16 (RBAC, User management, Import, Batch history) demonstrations ---')

  const adminU = `selftest_m16_admin_${Date.now()}`
  await prisma.user.create({ data: { username: adminU, passwordHash: bcrypt.hashSync('p', 10), role: 'ADMIN', mustChangePassword: false } })
  const admin = await authService.login({ username: adminU, password: 'p' })
  ok = assert(admin.lastLoginAt !== null, 'rbac: login stamps lastLoginAt') && ok

  // A) CHANNEL GATE (isChannelAllowed) -------------------------------------
  for (const ch of ['sale:create', 'inventory:list', 'delivery:create', 'fridge:logTemp'] as const) {
    ok = assert(isChannelAllowed(ch, 'WORKER'), `gate: worker may call ${ch}`) && ok
  }
  for (const ch of ['invoice:cancel', 'backup:restore', 'expense:create', 'cash:getDay', 'settings:update', 'user:create', 'report:gst', 'product:create', 'purchase:delete', 'damage:create'] as const) {
    ok = assert(!isChannelAllowed(ch, 'WORKER'), `gate: worker blocked from ${ch}`) && ok
  }
  ok = assert(isChannelAllowed('user:create', 'ADMIN') && isChannelAllowed('report:gst', 'ADMIN'), 'gate: admin allowed everywhere') && ok
  ok = assert(isChannelAllowed('auth:login', null) && !isChannelAllowed('product:list', null), 'gate: no session limited to public channels') && ok

  // B) USER MANAGEMENT (admin) + worker creation ---------------------------
  const workerU = `selftest_m16_worker_${Date.now()}`
  const worker = await userService.create({ username: workerU, password: 'workerpass', role: 'WORKER', mustChangePassword: false })
  ok = assert(worker.role === 'WORKER' && worker.isActive, 'user: admin created a worker account') && ok
  ok = assert(await expectThrow(() => userService.create({ username: workerU, password: 'another', role: 'WORKER' })), 'user: duplicate username rejected') && ok

  // C) SERVICE-LAYER RBAC — sign in as the worker; admin-only services must reject ----------
  await authService.login({ username: workerU, password: 'workerpass' })
  const minimalSettings = { agencyName: '', gstNumber: '', drugLicenseNumber: '', address: '', phone: '', email: '', stateCode: '', invoicePrefix: 'INV-', invoiceNumberStart: 1, lowStockDefault: 10, backupKeepCount: 14 }
  const minimalProduct = { productCode: 'X', productName: 'X', gstRatePercent: 12, unitType: 'STRIP' as const, purchasePrice: 0, sellingPrice: 0, mrp: 0, minimumStockLevel: 0 }
  ok = assert(await expectThrow(() => saleService.cancel('nope'), 'FORBIDDEN'), 'service: worker cannot cancel invoices') && ok
  ok = assert(await expectThrow(() => backupService.restore('nope.zip'), 'FORBIDDEN'), 'service: worker cannot restore backups') && ok
  ok = assert(await expectThrow(() => expenseService.create({ category: 'MISC', amount: 1, paymentMode: 'CASH' }), 'FORBIDDEN'), 'service: worker cannot access expenses') && ok
  ok = assert(await expectThrow(() => cashRegisterService.getDay('2099-01-01'), 'FORBIDDEN'), 'service: worker cannot access the cash register') && ok
  ok = assert(await expectThrow(() => settingsService.update(minimalSettings), 'FORBIDDEN'), 'service: worker cannot modify settings') && ok
  ok = assert(await expectThrow(() => userService.create({ username: 'z', password: 'zzzzzz', role: 'WORKER' }), 'FORBIDDEN'), 'service: worker cannot create users') && ok
  ok = assert(await expectThrow(() => reportService.gst(undefined), 'FORBIDDEN'), 'service: worker cannot access GST reports') && ok
  ok = assert(await expectThrow(() => productService.create(minimalProduct), 'FORBIDDEN'), 'service: worker cannot create products') && ok
  ok = assert(await expectThrow(() => purchaseService.create({ supplierId: 'x', lineItems: [{ productId: 'x', batchNumber: 'b', quantity: 1, purchasePrice: 1, expiryDate: '2099-01-01' }] }), 'FORBIDDEN'), 'service: worker cannot create purchases') && ok

  // D) WORKER-ALLOWED services succeed -------------------------------------
  const del = await homeDeliveryService.create({ customerName: 'M16 Worker Delivery', address: '1 Test Street' })
  ok = assert(del.createdBy === worker.id, 'service: worker CAN create a delivery (allowed)') && ok
  await prisma.homeDelivery.delete({ where: { id: del.id } })

  // E) Disabled accounts cannot sign in; reset-password works --------------
  await authService.login({ username: adminU, password: 'p' }) // back to admin
  await userService.update(worker.id, { isActive: false })
  ok = assert(await expectThrow(() => authService.login({ username: workerU, password: 'workerpass' }), 'AUTH_DISABLED'), 'auth: a disabled account cannot sign in') && ok
  await userService.update(worker.id, { isActive: true })
  await userService.resetPassword(worker.id, { newPassword: 'resetpass1', mustChangePassword: false })
  const reLogin = await authService.login({ username: workerU, password: 'resetpass1' })
  ok = assert(reLogin.id === worker.id, 'user: reset password lets the user sign in with the new password') && ok
  await authService.login({ username: adminU, password: 'p' }) // back to admin

  // F) Lockout protection — the last active admin cannot be disabled/demoted -----------------
  const otherAdmins = (await prisma.user.findMany({ where: { role: 'ADMIN', isActive: true, id: { not: admin.id } }, select: { id: true } })).map((r) => r.id)
  try {
    if (otherAdmins.length) await prisma.user.updateMany({ where: { id: { in: otherAdmins } }, data: { isActive: false } })
    ok = assert(await expectThrow(() => userService.update(admin.id, { isActive: false }), 'VALIDATION'), 'user: cannot disable the last active admin') && ok
    ok = assert(await expectThrow(() => userService.update(admin.id, { role: 'WORKER' }), 'VALIDATION'), 'user: cannot demote the last active admin') && ok
  } finally {
    if (otherAdmins.length) await prisma.user.updateMany({ where: { id: { in: otherAdmins } }, data: { isActive: true } })
  }

  // G) IMPORT — all-or-nothing ---------------------------------------------
  const productsBefore = await prisma.product.count()
  const badCsv = [
    'Product Code,Product Name,Generic Name,HSN,GST Rate,MRP,Purchase Price,Selling Price,Unit,Minimum Stock',
    ',M16 Import Valid,Generic,30049099,12,10,5,8,STRIP,5',
    ',,Generic,30049099,12,10,5,8,STRIP,5', // missing name -> error
    'PARA500,Paracetamol dup,Paracetamol,30049099,12,10,5,8,STRIP,5' // duplicate of seed product
  ].join('\r\n')
  const badPreview = await importService.parse('products', badCsv)
  ok = assert(badPreview.errorRows >= 1, 'import: preview flags rows with errors') && ok
  ok = assert(badPreview.duplicateRows >= 1, 'import: preview flags duplicate rows') && ok
  ok = assert(!badPreview.canImport, 'import: a file with errors/duplicates cannot be imported') && ok
  ok = assert(await expectThrow(() => importService.commit('products', badCsv), 'VALIDATION'), 'import: commit blocked when invalid (all-or-nothing)') && ok
  ok = assert((await prisma.product.count()) === productsBefore, 'import: nothing imported from a blocked file') && ok

  const goodCsv = [
    'Product Code,Product Name,Generic Name,HSN,GST Rate,MRP,Purchase Price,Selling Price,Unit,Minimum Stock',
    'M16TESTA,M16 Import A,Generic A,30049099,5,10,5,8,STRIP,5',
    'M16TESTB,M16 Import B,Generic B,30049099,12,20,9,15,BOX,3'
  ].join('\r\n')
  const goodPreview = await importService.parse('products', goodCsv)
  ok = assert(goodPreview.canImport && goodPreview.validRows === 2, 'import: a clean file is importable') && ok
  const result = await importService.commit('products', goodCsv)
  ok = assert(result.imported === 2 && (await prisma.product.count()) === productsBefore + 2, 'import: clean file imports all rows in one transaction') && ok
  await prisma.product.deleteMany({ where: { productCode: { in: ['M16TESTA', 'M16TESTB'] } } })

  // H) BATCH HISTORY — purchase creates a traceable batch ------------------
  const para = await prisma.product.findUniqueOrThrow({ where: { productCode: 'PARA500' } })
  const supplier = await prisma.supplier.findFirstOrThrow()
  const paraStockBefore = para.currentStock
  const purch = await purchaseService.create({ supplierId: supplier.id, lineItems: [{ productId: para.id, batchNumber: `M16-BATCH-${Date.now()}`, quantity: 10, purchasePrice: 5, expiryDate: '2099-12-31' }] })
  const newBatch = await prisma.batch.findFirstOrThrow({ where: { productId: para.id, batchNumber: { startsWith: 'M16-BATCH-' } }, orderBy: { createdAt: 'desc' } })
  const tl = await batchHistoryService.timeline(newBatch.id)
  ok = assert(tl.movements.some((m) => m.type === 'PURCHASE') && tl.batch.initialQuantity === 10, 'batch-history: timeline shows the purchase + initial quantity') && ok
  const hist = await batchHistoryService.history({ productId: para.id })
  ok = assert(hist.some((r) => r.batchId === newBatch.id && r.currentQuantity === 10), 'batch-history: lists the batch with its current quantity') && ok
  // Cleanup the purchase + batch, restore PARA500 stock.
  await prisma.inventoryAuditLog.deleteMany({ where: { referenceId: purch.id } })
  await prisma.inventoryAuditLog.deleteMany({ where: { batchId: newBatch.id } })
  await prisma.purchaseLineItem.deleteMany({ where: { purchaseId: purch.id } })
  await prisma.purchase.delete({ where: { id: purch.id } })
  await prisma.batch.delete({ where: { id: newBatch.id } })
  await prisma.$transaction((tx) => recomputeProductStock(tx, para.id))
  const paraAfter = (await prisma.product.findUniqueOrThrow({ where: { id: para.id } })).currentStock
  ok = assert(paraAfter === paraStockBefore, 'batch-history: purchase test cleaned up — PARA500 stock restored') && ok

  // I) PRODUCTION VALIDATION — compact end-to-end on a throwaway product ----
  ok = (await runM16E2E()) && ok

  // Cleanup users.
  authService.logout()
  await prisma.user.deleteMany({ where: { username: { in: [adminU, workerU] } } })
  return ok
}

/** Compact end-to-end: product -> purchase -> sale -> expense -> cash -> delivery -> complaint -> missed -> backup -> reconcile. */
async function runM16E2E(): Promise<boolean> {
  const prisma = getPrisma()
  let ok = true
  log('[selftest] --- Milestone 16 production-validation end-to-end ---')

  const u = `selftest_m16_e2e_${Date.now()}`
  const me = await authService.login({ username: u, password: 'p' }).catch(async () => {
    await prisma.user.create({ data: { username: u, passwordHash: bcrypt.hashSync('p', 10), role: 'ADMIN', mustChangePassword: false } })
    return authService.login({ username: u, password: 'p' })
  })

  const supplier = await prisma.supplier.findFirstOrThrow()
  const customer = await prisma.customer.findFirstOrThrow({ where: { name: 'Walk-in Customer' } })

  // 1) Product
  const product = await productService.create({ productCode: `M16E2E-${Date.now()}`, productName: 'M16 E2E Drug', gstRatePercent: 12, unitType: 'STRIP', purchasePrice: 5, sellingPrice: 10, mrp: 12, minimumStockLevel: 2 })
  ok = assert(product.currentStock === 0, 'e2e: product created with zero stock') && ok

  // 2) Purchase (creates a batch, stock 0 -> 50)
  const purchase = await purchaseService.create({ supplierId: supplier.id, lineItems: [{ productId: product.id, batchNumber: 'E2E-B1', quantity: 50, purchasePrice: 5, expiryDate: '2099-12-31' }] })
  const afterPurchase = (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).currentStock
  ok = assert(afterPurchase === 50, 'e2e: purchase added stock (0 -> 50)') && ok

  // 3) Sale (FEFO -> 50 -> 46)
  const invoice = await saleService.create({ customerId: customer.id, paymentMode: 'CASH', lineItems: [{ productId: product.id, quantity: 4, sellingPrice: 10, discountPercent: 0 }] })
  const afterSale = (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).currentStock
  ok = assert(afterSale === 46 && invoice.grandTotal > 0, 'e2e: sale deducted stock + produced a GST invoice') && ok

  // 4) Expense, 5) Cash, 6) Delivery, 7) Complaint, 8) Missed
  const expense = await expenseService.create({ category: 'MISC', amount: 100, paymentMode: 'CASH', description: 'M16 e2e' })
  ok = assert(expense.id.length > 0, 'e2e: expense recorded') && ok
  const cash = await cashRegisterService.getDay(new Date().toISOString().slice(0, 10))
  ok = assert(typeof cash.expectedClosing === 'number', 'e2e: cash register day computed') && ok
  const delivery = await homeDeliveryService.create({ invoiceId: invoice.id, customerName: customer.name, address: 'E2E Address' })
  ok = assert(delivery.invoiceNumber === invoice.invoiceNumber, 'e2e: delivery linked to the invoice') && ok
  const complaint = await complaintService.create({ type: 'DELIVERY', invoiceId: invoice.id, description: 'E2E complaint' })
  ok = assert(complaint.status === 'OPEN', 'e2e: complaint logged') && ok
  const missed = await missedSaleService.create({ productText: 'M16 E2E Missed', quantity: 1, reason: 'OUT_OF_STOCK' })
  ok = assert(missed.id.length > 0, 'e2e: missed sale captured') && ok

  // 9) Backup, 10) Reconcile + integrity
  const { path: backupPath } = await backupService.create()
  ok = assert(existsSync(backupPath), 'e2e: backup created') && ok
  await reconcileStock()
  const batchSum = (await prisma.batch.aggregate({ _sum: { quantity: true }, where: { productId: product.id } }))._sum.quantity ?? 0
  const reconciled = (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).currentStock
  ok = assert(reconciled === batchSum && reconciled >= 0, 'e2e: reconcileStock keeps currentStock = batch sum, never negative') && ok

  // Cleanup (reverse dependency order) — leave the DB as we found it.
  await saleService.cancel(invoice.id)
  await prisma.homeDelivery.deleteMany({ where: { id: delivery.id } })
  await prisma.complaint.deleteMany({ where: { id: complaint.id } })
  await prisma.missedSale.deleteMany({ where: { id: missed.id } })
  await prisma.expense.deleteMany({ where: { id: expense.id } })
  await prisma.inventoryAuditLog.deleteMany({ where: { referenceId: invoice.id } })
  await prisma.invoiceLineItem.deleteMany({ where: { invoiceId: invoice.id } })
  await prisma.invoice.delete({ where: { id: invoice.id } })
  const e2eBatch = await prisma.batch.findFirst({ where: { productId: product.id } })
  if (e2eBatch) {
    await prisma.inventoryAuditLog.deleteMany({ where: { batchId: e2eBatch.id } })
    await prisma.purchaseLineItem.deleteMany({ where: { batchId: e2eBatch.id } })
    await prisma.batch.delete({ where: { id: e2eBatch.id } })
  }
  await prisma.inventoryAuditLog.deleteMany({ where: { referenceId: purchase.id } })
  await prisma.purchaseLineItem.deleteMany({ where: { purchaseId: purchase.id } })
  await prisma.purchase.delete({ where: { id: purchase.id } })
  await prisma.inventoryAuditLog.deleteMany({ where: { productId: product.id } })
  await prisma.product.delete({ where: { id: product.id } })
  authService.logout()
  await prisma.user.deleteMany({ where: { id: me.id } })
  return ok
}

/** H2: a user disabled or demoted mid-session loses access immediately (DB session revalidation). */
async function runH2Demo(): Promise<boolean> {
  const prisma = getPrisma()
  let ok = true
  log('[selftest] --- H2 (RBAC session revalidation) demonstrations ---')

  const uname = `selftest_h2_${Date.now()}`
  const u = await prisma.user.create({
    data: { username: uname, passwordHash: bcrypt.hashSync('p', 10), role: 'WORKER', mustChangePassword: false }
  })
  await authService.login({ username: uname, password: 'p' })
  ok = assert(getCurrentUser()?.role === 'WORKER', 'h2: worker signed in') && ok
  ok = assert((await revalidateSession())?.role === 'WORKER', 'h2: active worker stays valid on revalidation') && ok

  // Disable the account in the DB underneath the live session.
  await prisma.user.update({ where: { id: u.id }, data: { isActive: false } })
  const afterDisable = await revalidateSession()
  ok = assert(afterDisable === null && getCurrentUser() === null, 'h2: disabled user session revoked on next request') && ok

  // Re-enable + sign in, then promote to ADMIN in the DB underneath the session.
  await prisma.user.update({ where: { id: u.id }, data: { isActive: true } })
  await authService.login({ username: uname, password: 'p' })
  await prisma.user.update({ where: { id: u.id }, data: { role: 'ADMIN' } })
  ok = assert((await revalidateSession())?.role === 'ADMIN', 'h2: role change reflected on revalidation') && ok

  authService.logout()
  await prisma.user.deleteMany({ where: { id: u.id } })
  return ok
}

async function runSecurityEventDemo(): Promise<boolean> {
  const prisma = getPrisma()
  let ok = true
  log('[selftest] --- SEC-4 (security event log) demonstrations ---')

  const uname = `selftest_sec_${Date.now()}`
  const u = await prisma.user.create({
    data: { username: uname, passwordHash: bcrypt.hashSync('p', 10), role: 'ADMIN', mustChangePassword: false }
  })

  // A failed login, a successful login, and a logout should each append exactly one row.
  let failThrew = false
  try { await authService.login({ username: uname, password: 'wrong' }) } catch { failThrew = true }
  ok = assert(failThrew, 'sec4: wrong password rejected') && ok
  await authService.login({ username: uname, password: 'p' })
  await authService.logout()

  const events = await securityEventService.list(100)
  const mine = events.filter((e) => e.username === uname)
  ok = assert(mine.some((e) => e.action === 'LOGIN_FAILED'), 'sec4: LOGIN_FAILED recorded') && ok
  ok = assert(mine.some((e) => e.action === 'LOGIN_SUCCESS'), 'sec4: LOGIN_SUCCESS recorded') && ok
  ok = assert(mine.some((e) => e.action === 'LOGOUT'), 'sec4: LOGOUT recorded') && ok

  // Append-only: the DB trigger must reject a DELETE on a SecurityAuditLog row.
  const row = mine[0]
  let deleteBlocked = false
  try { await prisma.securityAuditLog.delete({ where: { id: row.id } }) } catch { deleteBlocked = true }
  ok = assert(deleteBlocked, 'sec4: SecurityAuditLog is append-only (DELETE blocked by trigger)') && ok

  await prisma.user.deleteMany({ where: { id: u.id } })
  return ok
}

async function runInvariantDemo(): Promise<boolean> {
  let ok = true
  log('[selftest] --- M2 (DB invariant integrity) demonstrations ---')
  const prisma = getPrisma()

  // The whole DB must be internally consistent after every flow above.
  const result = await integrityService.verifyInvariants()
  ok = assert(result.ok, `m2: verifyInvariants clean (${result.violations.length} violations)`) && ok
  if (!result.ok) for (const v of result.violations.slice(0, 5)) log(`[selftest]   violation: ${v}`)

  // The negative-quantity trigger must reject a direct bad write.
  const p = await prisma.product.findFirst({ where: { batches: { some: {} } }, include: { batches: true } })
  if (p && p.batches[0]) {
    let blocked = false
    try {
      await prisma.batch.update({ where: { id: p.batches[0].id }, data: { quantity: -1 } })
    } catch { blocked = true }
    ok = assert(blocked, 'm2: negative Batch.quantity blocked by trigger') && ok
  }
  return ok
}

export async function runSelfTest(): Promise<void> {
 try {
  // C1 defense-in-depth: this suite creates AND deletes rows (including append-only audit/
  // statutory rows) during cleanup. Never let it run unless the active userData is the
  // disposable, test-only directory — otherwise it would corrupt a live install.
  if (!isSelfTestUserDataIsolated(process.env.MEDAGENCY_SELFTEST_USERDATA, app.getPath('userData'))) {
    log('[selftest] ABORTED — refusing to run against a non-disposable userData (live-DB protection)')
    flushLog()
    return
  }
  const prisma = getPrisma()
  let ok = true

  const product = await prisma.product.findUnique({ where: { productCode: 'PARA500' } })
  const customer = await prisma.customer.findFirst({ where: { name: 'Walk-in Customer' } })
  if (!product || !customer) {
    log('[selftest] FAIL — seed data missing (PARA500 / Walk-in Customer)')
    flushLog()
    return
  }

  // Sign in as a throwaway admin so the core flow (which now includes the admin-gated
  // invoice cancel) has an authorised session. Each later demo manages its own session.
  const rootUser = `selftest_root_${Date.now()}`
  await prisma.user.create({ data: { username: rootUser, passwordHash: bcrypt.hashSync('p', 10), role: 'ADMIN', mustChangePassword: false } })
  await authService.login({ username: rootUser, password: 'p' })

  const before = product.currentStock
  const batchesBefore = await prisma.batch.findMany({ where: { productId: product.id }, orderBy: { expiryDate: 'asc' } })
  const earliest = batchesBefore[0]

  // 1) Create a sale for 10 units -> stock down by 10, earliest batch deducted (FEFO), audit written.
  const inv = await saleService.create({
    customerId: customer.id,
    lineItems: [{ productId: product.id, quantity: 10, sellingPrice: product.sellingPrice, discountPercent: 0 }]
  })
  const afterSale = await prisma.product.findUniqueOrThrow({ where: { id: product.id } })
  ok = assert(afterSale.currentStock === before - 10, `stock ${before} -> ${afterSale.currentStock} after selling 10`) && ok

  const earliestAfter = await prisma.batch.findUniqueOrThrow({ where: { id: earliest.id } })
  ok = assert(earliestAfter.quantity === earliest.quantity - 10, 'FEFO deducted from earliest-expiry batch') && ok

  const saleAudit = await prisma.inventoryAuditLog.count({ where: { referenceId: inv.id, action: 'SALE_CREATED' } })
  ok = assert(saleAudit >= 1, 'SALE_CREATED audit entry written') && ok
  ok = assert(inv.invoiceNumber.length > 0, `invoice number generated: ${inv.invoiceNumber}`) && ok
  ok = assert(inv.grandTotal > 0 && inv.taxTotal > 0, 'invoice has positive tax + grand total') && ok

  // 2) Cancel -> stock restored exactly, SALE_CANCELLED audit, invoice kept as CANCELLED.
  const cancelled = await saleService.cancel(inv.id)
  const afterCancel = await prisma.product.findUniqueOrThrow({ where: { id: product.id } })
  ok = assert(afterCancel.currentStock === before, `stock restored to ${before} after cancel`) && ok
  ok = assert(cancelled.status === 'CANCELLED', 'invoice marked CANCELLED (not deleted)') && ok
  const cancelAudit = await prisma.inventoryAuditLog.count({ where: { referenceId: inv.id, action: 'SALE_CANCELLED' } })
  ok = assert(cancelAudit >= 1, 'SALE_CANCELLED audit entry written') && ok

  // 3) No negative stock: selling more than available must throw.
  let threw = false
  try {
    await saleService.create({
      customerId: customer.id,
      lineItems: [{ productId: product.id, quantity: before + 9999, sellingPrice: product.sellingPrice, discountPercent: 0 }]
    })
  } catch {
    threw = true
  }
  ok = assert(threw, 'over-sell rejected (no negative stock)') && ok
  const afterReject = await prisma.product.findUniqueOrThrow({ where: { id: product.id } })
  ok = assert(afterReject.currentStock === before, 'stock unchanged after rejected over-sell') && ok

  // Release the root session so each demo below starts from a clean (signed-out) state.
  authService.logout()
  await prisma.user.deleteMany({ where: { username: rootUser } })

  // Milestone 8 foundations demonstrations.
  ok = (await runM8Demos()) && ok

  // Milestone 9 Schedule H1 demonstrations.
  ok = (await runM9Demos()) && ok

  // Milestone 10 expiry / goods-return demonstrations.
  ok = (await runM10Demos()) && ok

  // Milestone 11 refrigerator temperature log demonstrations.
  ok = (await runM11Demos()) && ok

  // Milestone 12 damage register demonstrations.
  ok = (await runM12Demos()) && ok

  // Milestone 13 expenses + daily cash register demonstrations.
  ok = (await runM13Demos()) && ok

  // Milestone 14 home delivery + complaint + missed sales demonstrations.
  ok = (await runM14Demos()) && ok

  // Milestone 15 reports hub + GST summary demonstrations.
  ok = (await runM15Demos()) && ok

  // Milestone 16 RBAC + user management + import + batch history + production validation.
  ok = (await runM16Demos()) && ok

  // H2 RBAC session revalidation (disabled/demoted mid-session loses access immediately).
  ok = (await runH2Demo()) && ok

  // SEC-4 security event log (append-only auth/user/backup/settings trail).
  ok = (await runSecurityEventDemo()) && ok

  // M2 DB invariant integrity (verifyInvariants + trigger enforcement), run last so it sees
  // the end-state of every flow above.
  ok = (await runInvariantDemo()) && ok

  log(`[selftest] ${ok ? 'ALL PASSED ✅' : 'SOME FAILED ❌'}`)
 } catch (err) {
  log(`[selftest] EXCEPTION — ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`)
 } finally {
  flushLog()
 }
}
