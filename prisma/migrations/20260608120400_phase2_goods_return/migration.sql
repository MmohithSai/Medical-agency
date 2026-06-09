-- Phase 2 (M10): expiry / goods-return register + credit note. Stock-movement fields are immutable.
CREATE TABLE "GoodsReturn" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "type" TEXT NOT NULL,
    "supplierId" TEXT,
    "batchId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productNameSnapshot" TEXT NOT NULL,
    "batchNumber" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "expirySnapshot" DATETIME NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',
    "actionTaken" TEXT NOT NULL DEFAULT '',
    "costValue" REAL NOT NULL DEFAULT 0,
    "creditNoteRef" TEXT NOT NULL DEFAULT '',
    "creditNoteDate" DATETIME,
    "creditNoteAmount" REAL,
    "itcReversedAmount" REAL,
    "creditNoteStatus" TEXT NOT NULL DEFAULT 'NONE',
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE INDEX "GoodsReturn_type_idx" ON "GoodsReturn"("type");
CREATE INDEX "GoodsReturn_supplierId_idx" ON "GoodsReturn"("supplierId");
CREATE INDEX "GoodsReturn_productId_idx" ON "GoodsReturn"("productId");
CREATE INDEX "GoodsReturn_createdAt_idx" ON "GoodsReturn"("createdAt");
CREATE INDEX "GoodsReturn_creditNoteStatus_idx" ON "GoodsReturn"("creditNoteStatus");
