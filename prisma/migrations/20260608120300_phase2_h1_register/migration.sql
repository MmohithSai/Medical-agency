-- Phase 2 (M9): Schedule H1 register. Append-only, retained >=3 years; corrections are new rows.
CREATE TABLE "H1RegisterEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceId" TEXT NOT NULL,
    "invoiceLineId" TEXT,
    "productId" TEXT NOT NULL,
    "drugNameSnapshot" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "supplyDate" DATETIME NOT NULL,
    "patientName" TEXT NOT NULL,
    "patientAddress" TEXT NOT NULL DEFAULT '',
    "patientPhone" TEXT NOT NULL DEFAULT '',
    "prescriberName" TEXT NOT NULL,
    "prescriberAddress" TEXT NOT NULL DEFAULT '',
    "prescriberRegNo" TEXT NOT NULL DEFAULT '',
    "prescriberPhone" TEXT NOT NULL DEFAULT '',
    "prescriptionImagePath" TEXT,
    "createdBy" TEXT NOT NULL,
    "isCorrection" BOOLEAN NOT NULL DEFAULT false,
    "correctsEntryId" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE INDEX "H1RegisterEntry_invoiceId_idx" ON "H1RegisterEntry"("invoiceId");
CREATE INDEX "H1RegisterEntry_supplyDate_idx" ON "H1RegisterEntry"("supplyDate");
CREATE INDEX "H1RegisterEntry_patientName_idx" ON "H1RegisterEntry"("patientName");
CREATE INDEX "H1RegisterEntry_prescriberName_idx" ON "H1RegisterEntry"("prescriberName");
CREATE INDEX "H1RegisterEntry_productId_idx" ON "H1RegisterEntry"("productId");
