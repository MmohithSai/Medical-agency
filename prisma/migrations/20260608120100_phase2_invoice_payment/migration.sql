-- Phase 2 (M8.3): payment capture on Invoice (feeds the daily cash register).
ALTER TABLE "Invoice" ADD COLUMN "paymentMode" TEXT NOT NULL DEFAULT 'CASH';
ALTER TABLE "Invoice" ADD COLUMN "amountReceived" REAL NOT NULL DEFAULT 0;
