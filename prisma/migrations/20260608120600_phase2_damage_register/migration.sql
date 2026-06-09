-- Phase 2 (M12): damage register. APPEND-ONLY stock write-off; one DAMAGE_WRITEOFF audit row per entry.
CREATE TABLE "DamageEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "batchId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productNameSnapshot" TEXT NOT NULL,
    "batchNumber" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "expirySnapshot" DATETIME NOT NULL,
    "reason" TEXT NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "costValue" REAL NOT NULL DEFAULT 0,
    "photoPath" TEXT NOT NULL DEFAULT '',
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE INDEX "DamageEntry_productId_idx" ON "DamageEntry"("productId");
CREATE INDEX "DamageEntry_batchId_idx" ON "DamageEntry"("batchId");
CREATE INDEX "DamageEntry_reason_idx" ON "DamageEntry"("reason");
CREATE INDEX "DamageEntry_createdAt_idx" ON "DamageEntry"("createdAt");
