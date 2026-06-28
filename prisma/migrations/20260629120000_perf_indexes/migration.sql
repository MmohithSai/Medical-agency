-- L2: composite indexes for the hot list/report queries (filter-by-status/mode + sort-by-date).
-- These back the dense operational tables (invoices, expenses, returns, audit, fridge log) so they
-- stay responsive as data grows. Pure additive — no data change.
CREATE INDEX IF NOT EXISTS "Invoice_status_date_idx" ON "Invoice"("status", "date");
CREATE INDEX IF NOT EXISTS "Invoice_paymentMode_date_idx" ON "Invoice"("paymentMode", "date");
CREATE INDEX IF NOT EXISTS "Expense_paymentMode_date_idx" ON "Expense"("paymentMode", "date");
CREATE INDEX IF NOT EXISTS "GoodsReturn_creditNoteStatus_createdAt_idx" ON "GoodsReturn"("creditNoteStatus", "createdAt");
CREATE INDEX IF NOT EXISTS "InventoryAuditLog_batchId_date_idx" ON "InventoryAuditLog"("batchId", "date");
CREATE INDEX IF NOT EXISTS "InventoryAuditLog_referenceId_action_idx" ON "InventoryAuditLog"("referenceId", "action");
CREATE INDEX IF NOT EXISTS "FridgeTempLog_fridgeUnitId_date_slot_idx" ON "FridgeTempLog"("fridgeUnitId", "date", "slot");
