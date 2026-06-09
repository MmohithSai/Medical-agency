-- Phase 2 (M8.2): drug schedule flags + cold-chain on Product.
ALTER TABLE "Product" ADD COLUMN "isScheduleH" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Product" ADD COLUMN "isScheduleH1" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Product" ADD COLUMN "isScheduleX" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Product" ADD COLUMN "requiresColdChain" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Product" ADD COLUMN "storageMinTempC" REAL;
ALTER TABLE "Product" ADD COLUMN "storageMaxTempC" REAL;
