-- Phase 2 (M11): cold-chain refrigerator units + twice-daily temperature log (append-only).
CREATE TABLE "FridgeUnit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "minTempC" REAL NOT NULL DEFAULT 2,
    "maxTempC" REAL NOT NULL DEFAULT 8,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "FridgeTempLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fridgeUnitId" TEXT NOT NULL,
    "date" DATETIME NOT NULL,
    "slot" TEXT NOT NULL,
    "currentTempC" REAL NOT NULL,
    "minTempC" REAL NOT NULL,
    "maxTempC" REAL NOT NULL,
    "allowedMinC" REAL NOT NULL,
    "allowedMaxC" REAL NOT NULL,
    "withinRange" BOOLEAN NOT NULL,
    "excursionAction" TEXT NOT NULL DEFAULT '',
    "recordedBy" TEXT NOT NULL,
    "isCorrection" BOOLEAN NOT NULL DEFAULT false,
    "correctsEntryId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "FridgeTempLog_fridgeUnitId_fkey" FOREIGN KEY ("fridgeUnitId") REFERENCES "FridgeUnit" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "FridgeTempLog_fridgeUnitId_idx" ON "FridgeTempLog"("fridgeUnitId");
CREATE INDEX "FridgeTempLog_date_idx" ON "FridgeTempLog"("date");
