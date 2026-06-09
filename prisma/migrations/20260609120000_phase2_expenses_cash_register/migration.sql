-- Phase 2 (M13): expense ledger + daily cash register.
-- Expense is editable CRUD; CashRegisterDay is one row per day (unique date), closing locks it.
-- Money is Float (REAL) rupees, rounded via round2 (decision P2-1).

CREATE TABLE "Expense" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "amount" REAL NOT NULL DEFAULT 0,
    "paymentMode" TEXT NOT NULL DEFAULT 'CASH',
    "isRecurring" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT NOT NULL DEFAULT '',
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE INDEX "Expense_date_idx" ON "Expense"("date");
CREATE INDEX "Expense_category_idx" ON "Expense"("category");
CREATE INDEX "Expense_paymentMode_idx" ON "Expense"("paymentMode");

CREATE TABLE "CashRegisterDay" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "date" DATETIME NOT NULL,
    "openingCash" REAL NOT NULL DEFAULT 0,
    "cashSalesTotal" REAL NOT NULL DEFAULT 0,
    "cashExpensesTotal" REAL NOT NULL DEFAULT 0,
    "otherInflow" REAL NOT NULL DEFAULT 0,
    "otherOutflow" REAL NOT NULL DEFAULT 0,
    "expectedClosing" REAL NOT NULL DEFAULT 0,
    "actualClosing" REAL NOT NULL DEFAULT 0,
    "variance" REAL NOT NULL DEFAULT 0,
    "notes" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "closedAt" DATETIME,
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX "CashRegisterDay_date_key" ON "CashRegisterDay"("date");
CREATE INDEX "CashRegisterDay_date_idx" ON "CashRegisterDay"("date");
CREATE INDEX "CashRegisterDay_status_idx" ON "CashRegisterDay"("status");
