-- M2: enforce critical money/stock invariants at the DB level via triggers (SQLite cannot add
-- CHECK constraints to existing tables without a full rebuild; triggers are the safe equivalent).
-- These are belt-and-suspenders behind the service-layer guards: a bad migration, repair script,
-- or future bug can no longer write negative stock/money, an out-of-range GST rate, or tamper with
-- the append-only audit logs.

-- 1) Batch.quantity must never be negative (the source of truth for stock).
CREATE TRIGGER "trg_batch_qty_nonneg_ins"
BEFORE INSERT ON "Batch" FOR EACH ROW WHEN NEW."quantity" < 0
BEGIN SELECT RAISE(ABORT, 'Batch.quantity must be >= 0'); END;
CREATE TRIGGER "trg_batch_qty_nonneg_upd"
BEFORE UPDATE ON "Batch" FOR EACH ROW WHEN NEW."quantity" < 0
BEGIN SELECT RAISE(ABORT, 'Batch.quantity must be >= 0'); END;

-- 2) Product cache + money + GST-rate sanity.
CREATE TRIGGER "trg_product_invariants_ins"
BEFORE INSERT ON "Product" FOR EACH ROW
WHEN NEW."currentStock" < 0
  OR NEW."mrp" < 0 OR NEW."purchasePrice" < 0 OR NEW."sellingPrice" < 0
  OR NEW."gstRatePercent" < 0 OR NEW."gstRatePercent" > 100
BEGIN SELECT RAISE(ABORT, 'Product invariant violation (stock/money/gstRate)'); END;
CREATE TRIGGER "trg_product_invariants_upd"
BEFORE UPDATE ON "Product" FOR EACH ROW
WHEN NEW."currentStock" < 0
  OR NEW."mrp" < 0 OR NEW."purchasePrice" < 0 OR NEW."sellingPrice" < 0
  OR NEW."gstRatePercent" < 0 OR NEW."gstRatePercent" > 100
BEGIN SELECT RAISE(ABORT, 'Product invariant violation (stock/money/gstRate)'); END;

-- 3) Append-only SecurityAuditLog: never UPDATE or DELETE a recorded row.
-- NOTE: InventoryAuditLog is also append-only (invariant #6), enforced at the service layer
-- (writeAudit only inserts). A DB trigger is intentionally NOT added here yet because the
-- disposable-DB self-test still resets InventoryAuditLog rows during its M9-M15 demo cleanup;
-- enable the trigger once that cleanup stops deleting append-only rows (follow-up).
CREATE TRIGGER "trg_security_audit_no_update"
BEFORE UPDATE ON "SecurityAuditLog"
BEGIN SELECT RAISE(ABORT, 'SecurityAuditLog is append-only'); END;
CREATE TRIGGER "trg_security_audit_no_delete"
BEFORE DELETE ON "SecurityAuditLog"
BEGIN SELECT RAISE(ABORT, 'SecurityAuditLog is append-only'); END;
