# Phase 2 — Statutory & Operational Registers

Reference documentation for the drug-inspector-facing registers built on top of the V1
inventory/billing core. This is the *how it works* companion to the task tracker
(`TASKS.md`) and the binding rules (`.claude/skills/india-statutory-registers/SKILL.md`).

All registers share the same architecture as the rest of the app: **DB access is in the
Electron main process only**, the renderer talks to it over the typed IPC bridge, and every
stock-moving register obeys the inventory invariants. Money is `Float` rupees + `round2()`
throughout (decision P2-1).

## Cross-cutting rules (apply to every register)

1. **Append-only & retention-aware.** Statutory registers (H1, expiry/return, fridge,
   damage) never edit or delete a row. Corrections are *new* rows that reference the original
   (`correctsEntryId`) where the register supports corrections. Retain ≥ 3 years; never
   auto-purge inside that window.
2. **Attribution.** Every entry stamps `createdBy` (userId) + `createdAt`. The id comes from
   `authService.requireUserId()` (main-process session, set at login). Registers cannot be
   written while signed out — `requireUserId()` throws.
3. **Stock-removing registers obey the inventory invariants.** Expiry-return and damage
   write-offs run in **one SQLite transaction**: `mutate batch → recomputeProductStock()
   (SUM of batch quantities) → write audit → commit`. Never negative, never hard-delete the
   batch.
4. **Shared export.** All registers export through `registerExportService` (`register:export`
   IPC) + the renderer `exportRegister` helper — date-range PDF (local `printToPDF`, agency
   header) or CSV (BOM, Excel-safe). No per-module exporters.
5. **Offline attachments** (prescription scans, damage photos) go through `attachmentService`
   → `userData/attachments/<category>/<uuid.ext>`. Never base64-in-DB, never network. The
   backup ZIP includes the attachments folder.

## Registers at a glance

| Register | Milestone | Table(s) | Audit action | Route | Stock-moving |
|---|---|---|---|---|---|
| Schedule H1 | M9 | `H1RegisterEntry` | — (written in the sale txn) | `/registers/h1` | no |
| Expiry / Return | M10 | `GoodsReturn` | `EXPIRY_RETURN` | `/registers/expiry-returns` | yes |
| Refrigerator temp log | M11 | `FridgeUnit`, `FridgeTempLog` | — | `/registers/fridge` | no |
| **Damage** | **M12** | **`DamageEntry`** | **`DAMAGE_WRITEOFF`** | **`/registers/damage`** | **yes** |

### Financial / operational ledgers (not statutory, but built on the same architecture)

| Ledger | Milestone | Table(s) | Route | Notes |
|---|---|---|---|---|
| Expenses | M13 | `Expense` | `/expenses` | Editable CRUD; category + payment mode + recurring flag; monthly view, recurring auto-suggest |
| Daily cash register | M13 | `CashRegisterDay` | `/cash` | One row/day; auto cash sales + cash expenses; close locks, reopen appends a stamped correction note |
| Home delivery | M14 | `HomeDelivery` | `/delivery` | Standalone or invoice-linked; PENDING→DISPATCHED→DELIVERED/FAILED; proof photo |
| Complaints | M14 | `Complaint` | `/complaints` | Type + customer/invoice link; OPEN→IN_PROGRESS→RESOLVED with resolution + handledBy |
| Missed sales | M14 | `MissedSale` | `/missed-sales` | Free-text + optional product link; OPEN→ORDERED→FULFILLED/DROPPED; most-missed report |

Verified end-to-end by `npm run selftest` (in-Electron, real DB) — **71 checks, 0 failures**.

---

# Milestone 12 — Damage register

Records stock written off due to physical damage: breakage/leaks, cut strips / part-packs,
cold-chain temperature excursions, or other causes. It is an **append-only shrinkage record**
and a stock-removing register, so it follows the inventory invariants exactly.

## Data model — `DamageEntry`

`prisma/schema.prisma`, migration `prisma/migrations/20260608120600_phase2_damage_register/`.
Append-only: rows are never updated or deleted in normal operation.

| Field | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `batchId` | string | the batch the stock was deducted from |
| `productId` | string | |
| `productNameSnapshot` | string | product name captured at write-off time (survives later renames) |
| `batchNumber` | string | snapshot |
| `quantity` | int | units written off (> 0, ≤ batch quantity) |
| `expirySnapshot` | datetime | batch expiry captured at write-off time |
| `reason` | string | `BROKEN` \| `STRIP_CUT` \| `TEMP_EXCURSION` \| `OTHER` (`DAMAGE_REASONS`) |
| `notes` | string | free text, default `''` |
| `costValue` | float | `round2(quantity × batch.purchasePrice)` — the shrinkage basis |
| `photoPath` | string | optional `attachments/damage/<uuid.ext>`, default `''` |
| `createdBy` | string | userId from `requireUserId()` |
| `createdAt` / `updatedAt` | datetime | |

Indexed on `productId`, `batchId`, `reason`, `createdAt` (filter + report paths).

## IPC contract

Defined in `shared/ipc.ts`, handlers in `electron/ipc/handlers.ts`.

| Channel | Params | Result |
|---|---|---|
| `damage:create` | `DamageEntryInput` | `DamageEntryDTO` |
| `damage:list` | `DamageQuery \| void` | `DamageEntryDTO[]` |
| `damage:report` | `DateRangeQuery \| void` | `DamageReport` |

DTOs live in `shared/dto.ts`: `DamageEntryInput`, `DamageEntryDTO`, `DamageQuery`,
`DamageReportRow`, `DamageReport`. Zod validation (`damageEntryInputSchema`,
`damageQuerySchema`) is in `electron/services/validation.ts` and runs before anything reaches
the service.

## Service — `electron/services/damageService.ts`

### `create(input)` — the stock write-off

One transaction, in the invariant order:

```
parse + validate (zod)            damageEntryInputSchema.parse(input)
createdBy = requireUserId()       throws if signed out
$transaction:
  load batch (+ product)          NotFoundError if missing
  guard quantity ≤ batch.quantity InventoryError otherwise (no negative stock)
  batch.quantity -= quantity      mutate the source of truth
  recomputeProductStock(tx, …)    currentStock = SUM(batch.quantity) — never a delta
  insert DamageEntry              snapshots + costValue = round2(qty × purchasePrice)
  writeAudit DAMAGE_WRITEOFF      quantityDelta = -qty, referenceType 'DAMAGE', referenceId = entry.id
return get(entry.id)
```

If any step throws, the whole transaction rolls back — stock is left untouched (proven by the
"stock unchanged after rejected over-write-off" self-test check).

### `list(query)`
Date range (`from`/`to`) + optional `reason` filter, newest first.

### `report(range)`
Aggregates shrinkage by calendar month (`YYYY-MM`): `entries`, `unitsLost`, `shrinkageValue`,
plus grand totals. Drives the page's stat cards and the export metadata block.

## Renderer

- **`src/features/registers/DamageModal.tsx`** — standalone capture. Loads active products
  (`product:list`), then in-stock batches for the chosen product
  (`batch:listByProduct`, filtered to `quantity > 0`). Quantity is capped at the batch
  quantity; the live "stock value written off" reflects `qty × batch.purchasePrice`. Optional
  photo via `attachment:pick('damage')`. The modal also accepts a **preset batch** (used by the
  fridge quick-link) — in that mode the product/batch selectors are locked to the affected
  batch.
- **`src/features/registers/DamageRegisterPage.tsx`** (`/registers/damage`) — shrinkage stat
  cards (entries / units lost / shrinkage value), date + reason filters, the append-only list,
  and PDF/Excel export via `exportRegister`. "Record damage" opens the modal.
- **Navigation** — "Damage" under the **Registers** group in `AppShell.tsx`; route registered
  in `App.tsx`.

## Cold-chain link (closes M11.4)

The refrigerator temperature log (`FridgeLogPage.tsx`) records the action taken on a
temperature excursion. Its footer note now links to the Damage register
(`navigate('/registers/damage')`) so cold-chain stock spoiled by an excursion can be written
off with reason `TEMP_EXCURSION`. This is the quick-link that M11.4 deferred to M12.

## Tests

`runM12Demos()` in `electron/services/selftest.ts` (run via `npm run selftest`) proves, against
the real DB through Electron:

1. Writing off 3 units moves `currentStock` 110 → 107.
2. A single `DAMAGE_WRITEOFF` audit row is written for the entry.
3. `costValue` (shrinkage) is recorded and positive.
4. An over-write-off (qty > batch) is rejected.
5. Stock is unchanged after that rejected attempt (transaction rolled back).
6. `report()` aggregates units lost + shrinkage value.

Each demo creates a throwaway admin user, runs through the service (not raw SQL), then restores
the batch quantity and removes its rows so the dev DB stays stable across runs.

## File map (everything that changed for M12)

```
prisma/schema.prisma                                    + model DamageEntry
prisma/migrations/20260608120600_phase2_damage_register/migration.sql   (new)
shared/enums.ts                                         + DAMAGE_REASONS / DamageReason
shared/dto.ts                                           + DamageEntry{Input,DTO}, DamageQuery, DamageReport{,Row}
shared/ipc.ts                                           + damage:create|list|report
electron/services/validation.ts                         + damageEntryInputSchema, damageQuerySchema
electron/services/damageService.ts                      (new) create / get / list / report
electron/ipc/handlers.ts                                + damage:* handler registrations
src/features/registers/DamageModal.tsx                  (new)
src/features/registers/DamageRegisterPage.tsx           (new)
src/features/registers/FridgeLogPage.tsx                + Damage register quick-link
src/components/AppShell.tsx                             + Damage nav item
src/App.tsx                                             + /registers/damage route
electron/services/selftest.ts                           + runM12Demos()
```

---

# Milestone 13 — Expenses + Daily cash register

Two **financial** ledgers (not drug-inspector statutory registers, but built on the same
main-process / typed-IPC / `Float`+`round2` architecture). Both stamp `createdBy`.

## Expenses — `Expense`

Migration `prisma/migrations/20260609120000_phase2_expenses_cash_register/`. Unlike the
statutory registers, expenses are **editable CRUD** (operational records, not append-only).

| Field | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `date` | datetime | defaults to now |
| `category` | string | `RENT` \| `ELECTRICITY` \| `SALARY` \| `DELIVERY` \| `INTERNET` \| `MISC` (`EXPENSE_CATEGORIES`) |
| `description` | string | free text |
| `amount` | float | `round2`, > 0 |
| `paymentMode` | string | `CASH` \| `UPI` \| `BANK` (`EXPENSE_PAYMENT_MODES`) — **CASH** feeds the cash register |
| `isRecurring` | bool | drives the monthly auto-suggest |
| `notes` | string | |
| `createdBy` | string | `requireUserId()` |

**Service** `electron/services/expenseService.ts`: `create` / `update` / `remove` / `list`
(date-range + category) / `report` (totals by category + grand total + recurring count).
**IPC** `expense:create|update|delete|list|report`.
**UI** `src/features/expenses/ExpensesPage.tsx` (`/expenses`) + `ExpenseModal.tsx`: monthly
(`<input type="month">`) view, category total chips, **recurring auto-suggest** (recurring
items from the previous month not yet logged this month → one-click add), PDF/Excel export.

## Daily cash register — `CashRegisterDay`

**One row per calendar day** (unique `date`, stored at local noon to match the fridge log).
Cash sales and cash expenses are **auto-derived** — computed live while the day is OPEN,
**snapshotted** when CLOSED.

| Field | Type | Notes |
|---|---|---|
| `date` | datetime | unique, local-noon of the day |
| `openingCash` | float | defaults to the most recent CLOSED day's `actualClosing` |
| `cashSalesTotal` | float | auto: `amountReceived` on ACTIVE `paymentMode='CASH'` invoices that day |
| `cashExpensesTotal` | float | auto: `amount` on `paymentMode='CASH'` expenses that day |
| `otherInflow` / `otherOutflow` | float | manual cash in/out (top-up, bank deposit) |
| `expectedClosing` | float | `opening + cashSales − cashExpenses + otherIn − otherOut` |
| `actualClosing` | float | physically counted |
| `variance` | float | `actual − expected` (highlighted red when ≠ 0) |
| `status` | string | `OPEN` (editable) \| `CLOSED` (locked) |
| `closedAt` | datetime? | |
| `notes` | string | reopen appends a stamped `[Reopened …]` correction line |
| `createdBy` | string | |

**Service** `electron/services/cashRegisterService.ts`:
- `getDay(date)` — persisted row (live auto totals if OPEN) or a transient draft (`id: null`)
  whose opening defaults to the prior closed day.
- `save(input)` — upsert the editable fields of an OPEN day; recomputes auto totals + expected
  + variance. Rejects edits to a CLOSED day.
- `close(date)` — freeze auto totals, lock (`status='CLOSED'`, `closedAt`).
- `reopen(date)` — revert to OPEN and **append** a stamped correction note (append-only trail).
- `list(range)` / `report(range)` — month-range history + cash-sales/expenses/variance totals.

**IPC** `cash:getDay|save|close|reopen|list|report`.
**UI** `src/features/cash/CashRegisterPage.tsx` (`/cash`): day picker, editable opening/other/
counted fields, live derived cards (cash sales, cash expenses, expected, variance), Save /
Close / Reopen, and a month history table + summary + export.

## Tests

`runM13Demos()` in `electron/services/selftest.ts` proves, against the real DB through Electron
(on a dedicated far-future test day, idempotently purged first):

1. Expense entries stamp `createdBy`; `report` aggregates total spend + count + recurring count.
2. A CASH sale dated on the test day is picked up by the cash register's auto cash-sales total;
   a UPI expense is **excluded** from cash expenses.
3. A fresh day is an OPEN draft (`id: null`); saving computes expected closing; matching counted
   cash gives zero variance.
4. Close locks the day; a closed day rejects edits; reopen appends a `[Reopened …]` note.
5. The selftest sale is cancelled and PARA500 stock restored (no residue).

## File map (everything that changed for M13)

```
prisma/schema.prisma                                    + models Expense, CashRegisterDay
prisma/migrations/20260609120000_phase2_expenses_cash_register/migration.sql   (new)
shared/enums.ts                                         + EXPENSE_CATEGORIES, EXPENSE_PAYMENT_MODES, CASH_DAY_STATUS
shared/dto.ts                                           + Expense{Input,DTO}, ExpenseQuery, ExpenseReport; CashRegisterDay{DTO,Input}, CashRegisterQuery, CashRegisterReport
shared/ipc.ts                                           + expense:* and cash:* channels
electron/services/validation.ts                         + expense/cashRegister zod schemas
electron/services/expenseService.ts                     (new) create / update / remove / list / report
electron/services/cashRegisterService.ts                (new) getDay / save / close / reopen / list / report
electron/ipc/handlers.ts                                + expense:* and cash:* handler registrations
src/components/Icon.tsx                                 + cash, expense icons
src/features/expenses/ExpenseModal.tsx                  (new)
src/features/expenses/ExpensesPage.tsx                  (new)
src/features/cash/CashRegisterPage.tsx                  (new)
src/components/AppShell.tsx                             + Financial nav section (Expenses, Cash Register)
src/App.tsx                                             + /expenses and /cash routes
electron/services/selftest.ts                           + runM13Demos()
```

---

# Milestone 14 — Home delivery + Complaint + Missed sales

Three **operational** ledgers (editable, `createdBy`-stamped) on the standard main-process /
typed-IPC architecture. Migration `prisma/migrations/20260609130000_phase2_delivery_complaint_missed/`.

## Home delivery — `HomeDelivery`

Standalone, or linked to an invoice (snapshots the invoice number + pre-fills recipient/address
from the customer). Lifecycle `status`: **PENDING → DISPATCHED → DELIVERED** or **FAILED**.

- `homeDeliveryService.create(input)` — resolves invoice/customer snapshots; charge `round2`.
- `updateStatus(id, {status, failedReason?, proofPath?, deliveryPerson?})` — stamps
  `dispatchedAt` on DISPATCHED, `dispatchedAt`+`deliveredAt` on DELIVERED; **FAILED requires a
  reason**. Optional delivery-proof photo via `attachment:pick('delivery')`, opened with
  `attachment:open`.
- `list({from,to,status,search})`.

**IPC** `delivery:create|setStatus|list`. **UI** `src/features/delivery/` — `DeliveriesPage.tsx`
(`/delivery`), `DeliveryModal.tsx` (create), `DeliveryStatusModal.tsx` (delivered/failed capture).

## Complaint register — `Complaint`

`type` ∈ PRODUCT_QUALITY | SERVICE | BILLING | DELIVERY | OTHER. Lifecycle **OPEN →
IN_PROGRESS → RESOLVED**.

- `complaintService.create(input)` — optional customer/invoice link (snapshots invoice number).
- `setStatus(id, {status, resolution?, handledBy?})` — **RESOLVED requires a resolution** and
  stamps `resolvedAt`; moving back off RESOLVED clears `resolvedAt`.
- `list({from,to,type,status,search})`.

**IPC** `complaint:create|setStatus|list`. **UI** `src/features/complaints/` — `ComplaintsPage.tsx`
(`/complaints`), `ComplaintModal.tsx`, `ComplaintResolveModal.tsx`.

## Missed sales — `MissedSale`

Free-text demand capture (product text + strength + qty), optional catalogue product link.
Lifecycle **OPEN → ORDERED** (purchase suggested) **→ FULFILLED**, or **DROPPED**.

- `missedSaleService.create(input)` / `setStatus(id, {status})` / `list({from,to,reason,status,search})`.
- `report(range)` — **most-missed**: groups by `productText|strength` (case-insensitive), ranked
  by occurrences then units; returns `totalOccurrences`, `totalUnitsMissed`, `openCount`.

**IPC** `missedSale:create|setStatus|list|report`. **UI** `src/features/missed/` —
`MissedSalesPage.tsx` (`/missed-sales`, with most-missed chips + stat cards), `MissedSaleModal.tsx`.

## Tests

`runM14Demos()` in `electron/services/selftest.ts` proves, against the real DB through Electron:

1. Delivery created PENDING + `createdBy`; FAILED without a reason is rejected; DELIVERED stamps
   both `dispatchedAt` and `deliveredAt`.
2. Complaint created OPEN + `createdBy`; RESOLVED without a resolution is rejected; RESOLVED
   stamps `resolvedAt`.
3. Two `Azithromycin 500 mg` captures (different casing) collapse to one most-missed row
   (2×, 5 units); `openCount` reflects open follow-ups; status advances to ORDERED.

## File map (everything that changed for M14)

```
prisma/schema.prisma                                    + models HomeDelivery, Complaint, MissedSale
prisma/migrations/20260609130000_phase2_delivery_complaint_missed/migration.sql   (new)
shared/enums.ts                                         + DELIVERY_STATUS, COMPLAINT_TYPES/STATUS, MISSED_SALE_REASONS/STATUS
shared/dto.ts                                           + HomeDelivery/Complaint/MissedSale {Input,DTO,Query} + status inputs + MissedSaleReport
shared/ipc.ts                                           + delivery:*, complaint:*, missedSale:* channels
electron/services/validation.ts                         + zod schemas for all three
electron/services/homeDeliveryService.ts                (new) create / updateStatus / list
electron/services/complaintService.ts                   (new) create / setStatus / list
electron/services/missedSaleService.ts                  (new) create / setStatus / list / report
electron/ipc/handlers.ts                                + delivery/complaint/missedSale handler registrations
src/components/Icon.tsx                                 + delivery, complaint, missed icons
src/features/delivery/{DeliveriesPage,DeliveryModal,DeliveryStatusModal}.tsx   (new)
src/features/complaints/{ComplaintsPage,ComplaintModal,ComplaintResolveModal}.tsx   (new)
src/features/missed/{MissedSalesPage,MissedSaleModal}.tsx   (new)
src/components/AppShell.tsx                             + Operations nav section (Home Delivery, Complaints, Missed Sales)
src/App.tsx                                             + /delivery, /complaints, /missed-sales routes
electron/services/selftest.ts                           + runM14Demos()
```

---

# Milestone 15 — Reports hub + GST summary

A single **`/reports`** hub with switchable report tabs over a month range. Each report is built
in the renderer (`buildReport()`) into a `ReportView` whose `{columns, rows[][]}` cell matrix is
shared by both the on-screen table and the shared exporter (`register:export`) — so what you see
is exactly what exports, with no per-report exporter and no `any`.

## Report types

| Tab | Source | Dated | Notes |
|---|---|---|---|
| Sales | `report:sales` | yes | Invoices + totals (ACTIVE only) |
| GST summary | `report:gst` | yes | Output tax by rate, est. input tax, credit-note reversals |
| Purchases | `report:purchases` | yes | Active purchases + estimated input tax |
| Inventory | `report:inventory` | no | Current stock snapshot at purchase price |
| Expiry / Returns | `goodsReturn:report` | yes | (reuses M10 report) |
| Damage | `damage:report` | yes | (reuses M12 report) |
| Expenses | `expense:report` | yes | (reuses M13 report) |
| Cash register | `cash:report` | yes | (reuses M13 report) |

## `reportService` (`electron/services/reportService.ts`)

- `sales(range)` — invoice rows + **output GST by rate** (accumulated from `InvoiceLineItem`
  `gstRatePercent`/`cgst`/`sgst`/`igst`); totals count ACTIVE invoices only.
- `purchases(range)` — active purchases; **estimated input tax** = Σ(line total × product
  `gstRatePercent` / 100). Derived, because V1 purchases don't store a GST split.
- `inventory()` — active products, `stockValue = currentStock × purchasePrice`, low/out flags.
- `gst(range)` — composes sales + purchases: output tax by rate + totals, estimated input tax,
  credit-note + ITC-reversal totals (from `GoodsReturn` rows with `creditNoteStatus = RECEIVED`),
  and `netOutputTax = outputTaxTotal − estimatedInputTax`.

**GST is captured & reported, not filed.** Input tax is an estimate; e-filing / IRP e-invoicing
stays V2 (decision in `CLAUDE.md` / `TASKS.md`).

## Tests

`runM15Demos()` (real DB, through Electron, idempotent on a far-future test day):

1. Sales report totals match the created invoice; output-tax-by-rate is populated.
2. GST output tax total equals the invoice tax; `netOutputTax = output − estimated input`.
3. Inventory rows sum to the reported total stock value.
4. **`reconcileStock()` rebuilds `currentStock` from the batch sum** — unaffected by
   sales/returns/damage (the invariant-10 guarantee).
5. The selftest sale is cancelled and PARA500 stock restored.

Plus the existing M8–M14 suites cover H1-blocked-when-missing / cancel-keeps-H1, expiry-return &
damage deduct/never-negative/audit, and cash-day auto totals.

## Packaging

Re-verified with `npm run build` (typecheck → electron-vite build → electron-builder NSIS) →
**`release/Medical Agency-Setup-1.0.0.exe`** (114 MB, signed). The attachments folder + backup
round-trip are proven by the M8 self-test (`attachments/<category>/<uuid>` included in the backup
zip and restored).

## File map (everything that changed for M15)

```
shared/dto.ts                                           + GstRateSummaryRow, SalesReport, PurchaseReport, InventoryReport, GstSummary (+ rows)
shared/ipc.ts                                           + report:sales|purchases|inventory|gst channels
electron/services/reportService.ts                      (new) sales / purchases / inventory / gst
electron/ipc/handlers.ts                                + report:* handler registrations
src/features/reports/ReportsPage.tsx                    (new) hub: tabs + month range + shared cell-matrix render/export
src/App.tsx                                             /reports now mounts ReportsPage (was Placeholder)
electron/services/selftest.ts                           + runM15Demos()
```
