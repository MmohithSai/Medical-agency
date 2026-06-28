import { app, dialog } from 'electron'
import { handle } from './registry'
import { authService } from '../services/authService'
import { registerExportService } from '../services/registerExportService'
import { attachmentService } from '../services/attachmentService'
import { searchService } from '../services/searchService'
import { h1Service } from '../services/h1Service'
import { goodsReturnService } from '../services/goodsReturnService'
import { fridgeService } from '../services/fridgeService'
import { damageService } from '../services/damageService'
import { expenseService } from '../services/expenseService'
import { cashRegisterService } from '../services/cashRegisterService'
import { homeDeliveryService } from '../services/homeDeliveryService'
import { complaintService } from '../services/complaintService'
import { missedSaleService } from '../services/missedSaleService'
import { reportService } from '../services/reportService'
import { backupService } from '../services/backupService'
import { userService } from '../services/userService'
import { securityEventService } from '../services/securityEventService'
import { importService } from '../services/importService'
import { batchHistoryService } from '../services/batchHistoryService'
import { productService } from '../services/productService'
import { settingsService } from '../services/settingsService'
import { supplierService } from '../services/supplierService'
import { customerService } from '../services/customerService'
import { purchaseService } from '../services/purchaseService'
import { saleService } from '../services/saleService'
import { inventoryService } from '../services/inventoryService'
import { generateInvoicePdf } from '../services/invoicePdf'
import { reconcileStock } from '../services/stockCore'

/**
 * Registers all IPC handlers. Handlers are thin: validate-and-delegate to services.
 */
export function registerHandlers(): void {
  // --- App ---
  handle('app:ping', () => `pong @ ${app.getVersion()}`)

  // --- Auth ---
  handle('auth:status', () => authService.status())
  handle('auth:login', (input) => authService.login(input))
  handle('auth:logout', () => authService.logout())
  handle('auth:changePassword', (input) => authService.changePassword(input))

  // --- Settings ---
  handle('settings:get', () => settingsService.get())
  handle('settings:update', (input) => settingsService.update(input))

  // --- Products ---
  handle('product:list', (query) => productService.list(query ?? {}))
  handle('product:get', ({ id }) => productService.get(id))
  handle('product:create', (input) => productService.create(input))
  handle('product:update', ({ id, ...input }) => productService.update(id, input))
  handle('product:delete', ({ id }) => productService.remove(id))
  handle('product:categories', () => productService.categories())

  // --- Batches ---
  handle('batch:listByProduct', ({ productId }) => inventoryService.batchesByProduct(productId))

  // --- Suppliers ---
  handle('supplier:list', (q) => supplierService.list(q?.search))
  handle('supplier:create', (input) => supplierService.create(input))
  handle('supplier:update', ({ id, ...input }) => supplierService.update(id, input))
  handle('supplier:delete', ({ id }) => supplierService.remove(id))
  handle('supplier:purchases', ({ id }) => purchaseService.list().then((all) => all.filter((p) => p.supplierId === id)))

  // --- Customers ---
  handle('customer:list', (q) => customerService.list(q?.search))
  handle('customer:create', (input) => customerService.create(input))
  handle('customer:update', ({ id, ...input }) => customerService.update(id, input))
  handle('customer:delete', ({ id }) => customerService.remove(id))
  handle('customer:invoices', ({ id }) => saleService.list().then((all) => all.filter((i) => i.customerId === id)))

  // --- Purchases ---
  handle('purchase:list', (range) => purchaseService.list(range ?? undefined))
  handle('purchase:get', ({ id }) => purchaseService.get(id))
  handle('purchase:create', (input) => purchaseService.create(input))
  handle('purchase:delete', ({ id }) => purchaseService.remove(id))

  // --- Sales / Invoices ---
  handle('sale:preview', (input) => saleService.preview(input))
  handle('sale:create', (input) => saleService.create(input))
  handle('invoice:list', (q) => saleService.list(q ?? undefined))
  handle('invoice:get', ({ id }) => saleService.get(id))
  handle('invoice:cancel', ({ id }) => saleService.cancel(id))
  handle('invoice:pdf', ({ id }) => generateInvoicePdf(id))

  // --- Inventory ---
  handle('inventory:list', (query) => productService.list(query ?? {}))
  handle('inventory:expiry', (query) => inventoryService.expiry(query))
  handle('inventory:reconcile', () => reconcileStock())
  handle('inventory:audit', (q) => inventoryService.audit(q?.productId))

  // --- Dashboard ---
  handle('dashboard:summary', () => inventoryService.dashboard())

  // --- Global search ---
  handle('search:global', ({ query }) => searchService.global(query))

  // --- Schedule H1 register ---
  handle('h1:list', (q) => h1Service.list(q ?? {}))

  // --- Expiry / goods-return register ---
  handle('goodsReturn:create', (input) => goodsReturnService.create(input))
  handle('goodsReturn:attachCreditNote', ({ id, ...input }) => goodsReturnService.attachCreditNote(id, input))
  handle('goodsReturn:list', (q) => goodsReturnService.list(q ?? {}))
  handle('goodsReturn:report', (range) => goodsReturnService.report(range ?? undefined))

  // --- Refrigerator temperature log ---
  handle('fridge:listUnits', () => fridgeService.listUnits())
  handle('fridge:createUnit', (input) => fridgeService.createUnit(input))
  handle('fridge:updateUnit', ({ id, ...input }) => fridgeService.updateUnit(id, input))
  handle('fridge:logTemp', (input) => fridgeService.logTemp(input))
  handle('fridge:listLogs', (q) => fridgeService.listLogs(q ?? {}))
  handle('fridge:todayStatus', () => fridgeService.todayStatus())

  // --- Damage register ---
  handle('damage:create', (input) => damageService.create(input))
  handle('damage:list', (q) => damageService.list(q ?? {}))
  handle('damage:report', (range) => damageService.report(range ?? undefined))

  // --- Expenses ---
  handle('expense:create', (input) => expenseService.create(input))
  handle('expense:update', ({ id, ...input }) => expenseService.update(id, input))
  handle('expense:delete', ({ id }) => expenseService.remove(id))
  handle('expense:list', (q) => expenseService.list(q ?? {}))
  handle('expense:report', (range) => expenseService.report(range ?? undefined))

  // --- Daily cash register ---
  handle('cash:getDay', ({ date }) => cashRegisterService.getDay(date))
  handle('cash:save', (input) => cashRegisterService.save(input))
  handle('cash:close', ({ date }) => cashRegisterService.close(date))
  handle('cash:reopen', ({ date }) => cashRegisterService.reopen(date))
  handle('cash:list', (q) => cashRegisterService.list(q))
  handle('cash:report', (q) => cashRegisterService.report(q))

  // --- Home delivery ---
  handle('delivery:create', (input) => homeDeliveryService.create(input))
  handle('delivery:setStatus', ({ id, ...input }) => homeDeliveryService.updateStatus(id, input))
  handle('delivery:list', (q) => homeDeliveryService.list(q ?? {}))

  // --- Complaints ---
  handle('complaint:create', (input) => complaintService.create(input))
  handle('complaint:setStatus', ({ id, ...input }) => complaintService.setStatus(id, input))
  handle('complaint:list', (q) => complaintService.list(q ?? {}))

  // --- Missed sales ---
  handle('missedSale:create', (input) => missedSaleService.create(input))
  handle('missedSale:setStatus', ({ id, ...input }) => missedSaleService.setStatus(id, input))
  handle('missedSale:list', (q) => missedSaleService.list(q ?? {}))
  handle('missedSale:report', (range) => missedSaleService.report(range ?? undefined))

  // --- Reports hub ---
  handle('report:sales', (range) => reportService.sales(range ?? undefined))
  handle('report:purchases', (range) => reportService.purchases(range ?? undefined))
  handle('report:inventory', () => reportService.inventory())
  handle('report:gst', (range) => reportService.gst(range ?? undefined))

  // --- Register / report export (shared) ---
  handle('register:export', (req) => registerExportService.export(req))

  // --- Attachments (offline file store) ---
  handle('attachment:pick', ({ category }) => attachmentService.pick(category))
  handle('attachment:open', ({ relativePath }) => attachmentService.open(relativePath))
  handle('attachment:reveal', ({ relativePath }) => attachmentService.reveal(relativePath))

  // --- User management (admin-only; enforced by channel gate + requireAdmin in service) ---
  handle('user:list', () => userService.list())
  handle('user:create', (input) => userService.create(input))
  handle('user:update', ({ id, ...input }) => userService.update(id, input))
  handle('user:resetPassword', ({ id, ...input }) => userService.resetPassword(id, input))

  // --- Security event log (SEC-4, admin-only, read-only) ---
  handle('security:list', (q) => securityEventService.list(q?.limit))

  // --- Data import (admin-only) ---
  handle('import:template', ({ kind }) => importService.template(kind))
  handle('import:pickFile', () => importService.pickFile())
  handle('import:parse', ({ kind, content }) => importService.parse(kind, content))
  handle('import:commit', ({ kind, content }) => importService.commit(kind, content))

  // --- Batch history (admin-only) ---
  handle('batch:history', (q) => batchHistoryService.history(q ?? {}))
  handle('batch:timeline', ({ batchId }) => batchHistoryService.timeline(batchId))

  // --- Backup ---
  handle('backup:create', () => backupService.create())
  handle('backup:list', () => backupService.list())
  handle('backup:restore', async ({ path }) => {
    let target = path
    if (!target) {
      const res = await dialog.showOpenDialog({
        title: 'Restore backup',
        properties: ['openFile'],
        filters: [{ name: 'Backup ZIP', extensions: ['zip'] }]
      })
      if (res.canceled || res.filePaths.length === 0) return true
      target = res.filePaths[0]
    }
    return backupService.restore(target)
  })
}
