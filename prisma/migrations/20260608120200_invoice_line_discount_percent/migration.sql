-- Per-line discount is captured as a percentage; the resolved rupee amount stays in `discount`.
ALTER TABLE "InvoiceLineItem" ADD COLUMN "discountPercent" REAL NOT NULL DEFAULT 0;
