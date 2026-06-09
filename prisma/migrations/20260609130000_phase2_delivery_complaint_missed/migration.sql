-- Phase 2 (M14): home delivery + complaint register + missed sales.
-- Operational ledgers (editable). Every row stamps createdBy; money is Float (REAL) rupees.

CREATE TABLE "HomeDelivery" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceId" TEXT,
    "invoiceNumber" TEXT NOT NULL DEFAULT '',
    "customerId" TEXT,
    "customerName" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "phone" TEXT NOT NULL DEFAULT '',
    "deliveryPerson" TEXT NOT NULL DEFAULT '',
    "charge" REAL NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "dispatchedAt" DATETIME,
    "deliveredAt" DATETIME,
    "failedReason" TEXT NOT NULL DEFAULT '',
    "proofPath" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE INDEX "HomeDelivery_status_idx" ON "HomeDelivery"("status");
CREATE INDEX "HomeDelivery_customerId_idx" ON "HomeDelivery"("customerId");
CREATE INDEX "HomeDelivery_invoiceId_idx" ON "HomeDelivery"("invoiceId");
CREATE INDEX "HomeDelivery_createdAt_idx" ON "HomeDelivery"("createdAt");

CREATE TABLE "Complaint" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "type" TEXT NOT NULL,
    "customerId" TEXT,
    "customerName" TEXT NOT NULL DEFAULT '',
    "invoiceId" TEXT,
    "invoiceNumber" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "resolution" TEXT NOT NULL DEFAULT '',
    "resolvedAt" DATETIME,
    "handledBy" TEXT NOT NULL DEFAULT '',
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE INDEX "Complaint_status_idx" ON "Complaint"("status");
CREATE INDEX "Complaint_type_idx" ON "Complaint"("type");
CREATE INDEX "Complaint_customerId_idx" ON "Complaint"("customerId");
CREATE INDEX "Complaint_createdAt_idx" ON "Complaint"("createdAt");

CREATE TABLE "MissedSale" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "productText" TEXT NOT NULL,
    "strength" TEXT NOT NULL DEFAULT '',
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "productId" TEXT,
    "customerName" TEXT NOT NULL DEFAULT '',
    "customerId" TEXT,
    "reason" TEXT NOT NULL DEFAULT 'OUT_OF_STOCK',
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "notes" TEXT NOT NULL DEFAULT '',
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE INDEX "MissedSale_date_idx" ON "MissedSale"("date");
CREATE INDEX "MissedSale_status_idx" ON "MissedSale"("status");
CREATE INDEX "MissedSale_productId_idx" ON "MissedSale"("productId");
