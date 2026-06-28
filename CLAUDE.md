# CLAUDE.md

Persistent context for this repo. Read every session. Keep it accurate when decisions change.

## What this is
Offline Windows **desktop** app for an Indian medical (pharmaceutical) distribution agency: inventory, purchases, sales/billing, customers, suppliers, batch & expiry tracking, reports, backups. Runs with **no internet**. **RBAC: Admin + Worker roles** (M16) — Admin has full access, Worker is restricted to day-to-day sales & operations.

## Non-negotiable constraints
- **Fully offline.** No network calls at runtime. No cloud, no telemetry, no remote fonts/CDNs.
- **Windows desktop, installable** (electron-builder → NSIS). Must launch on a clean machine with no dev tools.
- **Stack is fixed:** Electron + React + TypeScript (strict) + Vite + SQLite + **Prisma v7 Rust-free**.
- **Money & stock correctness outrank everything.** When in doubt, choose the safer, more auditable path.

## Stack decisions (do not change without updating this file)
- **Prisma in Rust-free mode** — `previewFeatures = ["queryCompiler", "driverAdapters"]`, provider `prisma-client`, with `@prisma/adapter-better-sqlite3`. There must be **no Rust query-engine binary** in the generated output. The old Rust engine does not package into Electron cleanly — this is why we use the adapter.
- **better-sqlite3 is a native module** — run `electron-rebuild` after install (postinstall) so it matches Electron's ABI. `asarUnpack` the `*.node` files.
- **Database lives in `app.getPath('userData')`**, never inside the asar/app bundle. Create + migrate there on first launch.
- **Migrations apply at runtime** from bundled SQL files (no Prisma CLI on the user's machine), inside a transaction with a `_migrations` tracking check.
- **PDF/printing generated locally** (no internet).

## Architecture rules
- **All DB access is in the Electron MAIN process only.** The renderer NEVER imports Prisma or touches SQLite. It talks to main via `contextBridge` (preload) + typed IPC (`ipcMain.handle` / `ipcRenderer.invoke`).
- Security: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
- **Repository pattern.** Tables are accessed only through repositories. Services compose repositories and own business logic. No Prisma calls in IPC handlers or UI.
- **Strong typing end-to-end.** Shared DTO types in `/shared`. No `any`. Validate all IPC inputs (zod) before they reach services.
- **Future-proofing (design for, don't build):** UUID string PKs, `createdAt`/`updatedAt` everywhere, soft-delete where deletion is restricted — keeps a later PostgreSQL swap and cloud sync feasible.

## Folder structure
```
/electron               main process: app lifecycle, IPC handlers, DB, backup, migrations
/electron/repositories  repository pattern — one per aggregate
/electron/services      business logic: sales, purchases, inventory, reports
/electron/ipc           typed IPC channel definitions + handlers
/src                    React renderer
/src/features/<module>  feature-sliced UI
/src/components/ui       shared components
/shared                 TS types/DTOs shared between main & renderer
/prisma                 schema + migrations
/.claude/skills         project skills (see below)
```

## Critical invariants — never violate
Detail lives in the skills; this is the summary you must always honor.

1. **Batch quantities are the single source of truth for stock.** `Product.currentStock` is a cache. The ONLY way to change it is to recompute `SUM(batch.quantity)` for that product — never apply a delta directly. Order, in one transaction: **mutate batches → recompute currentStock → write audit → commit.** If they ever disagree, batches are right.
2. **Every multi-step stock operation runs in ONE SQLite transaction.** All-or-nothing.
3. **No negative inventory, ever.** Validate before committing.
4. **Sales deduct by FEFO** (earliest-expiry batch first, never expired batches), recording `batchId` per line.
5. **Cancel invoice** restores the exact recorded batch quantities; the invoice is marked `CANCELLED`, never deleted.
6. **Audit log is append-only.** Never UPDATE or DELETE audit rows. Every stock movement writes one.
7. **Batch history is never lost** — keep zero-quantity batches.
8. **Product deletion** only if no transactions reference it; otherwise soft-deactivate.
9. **Invoice numbers** are sequential + gapless (prefix + start from Settings), generated inside the save transaction.
10. **`reconcileStock()`** rebuilds all `currentStock` from batches; runs on startup and as a manual "Recalculate stock" action.

## India pharma billing — invoices must be compliant
- **Per-line GST**, not a single invoice total: each product has an HSN code + `gstRatePercent` (medicines span **5/12/18%**). Sum per-line tax.
- **CGST+SGST** for intra-state, **IGST** for inter-state (derive from state/GSTIN). Show the split.
- Agency **GSTIN + drug license number** on every invoice (from Settings).
- **Batch no. + expiry + MRP per line.** Rule 46 mandatory fields. Tax summary grouped by rate.
- Keep nullable `irn`/`qrCode` on Invoice for future e-invoicing (V2, do not build).

## Phase 2 — Statutory & operational registers (see `TASKS.md` Phase 2)
The agency client requires statutory + operational registers (Schedule H1, expiry/return + credit note, refrigerator temperature log, damage, missed sales, daily cash, monthly expense, home delivery, complaints). These are **required features**, built on the existing architecture. Rules that bind all register work:
- **Statutory registers are append-only & retained ≥3 years.** H1 register, goods-return register, fridge temp log: never edit/delete a row — corrections are new rows referencing the original (`correctsEntryId`). Treat like the audit log.
- **Every statutory/financial entry stamps `createdBy` (userId) + `createdAt`.** Get the id from `authService.getCurrentUserId()` / `requireUserId()` (main-process session set at login). Registers must not be written while signed out.
- **Stock-removing registers obey the inventory invariants.** Expiry-return and damage write-offs use audit actions `EXPIRY_RETURN` / `DAMAGE_WRITEOFF` and follow mutate-batch → recompute `currentStock` → audit → commit, one txn, never negative, never hard-delete the batch.
- **Offline attachments** (prescription scans, damage photos, delivery proof) go through `attachmentService` → `userData/attachments/<category>/<uuid.ext>` (never base64-in-DB, never network). The **backup ZIP includes the attachments folder** (`backupService`), and restore preserves it.
- **Shared export.** All registers/reports export via `registerExportService` (`register:export` IPC) + renderer `exportRegister` helper — date-range PDF/CSV with the agency header. Do not write per-module exporters.
- **Money stays `Float` rupees + `round2()`** across new financial tables too (Decision P2-1 in TASKS.md) — one representation app-wide; do **not** introduce integer-paise (avoids rupee↔paise conversion bugs).
- **GST is captured, not filed** — record credit-note / ITC-reversal figures and report them; e-filing/IRP stays V2.

Schema landed so far: `Product.isScheduleH/H1/X`, `Product.requiresColdChain` + `storageMin/MaxTempC?`; `Invoice.paymentMode` + `amountReceived`; `InvoiceLineItem.discountPercent` (per-line discount is a **percent**, resolved to a rupee `discount` server-side); audit actions `EXPIRY_RETURN`/`DAMAGE_WRITEOFF`; **`H1RegisterEntry`** (M9, append-only); **`GoodsReturn`** (M10 — stock-movement fields immutable, credit-note fields filled in later); **`FridgeUnit`** + **`FridgeTempLog`** (M11, append-only AM/PM cold-chain log); **`DamageEntry`** (M12, append-only shrinkage write-off); **`Expense`** (M13, editable CRUD financial ledger) + **`CashRegisterDay`** (M13, one row/day, unique date; closing locks, reopen appends a stamped correction note); **`HomeDelivery`** + **`Complaint`** + **`MissedSale`** (M14, editable operational ledgers). **All Phase 2 tables have now landed.** Auth gate + Schedule H1 + Expiry/Return + Fridge-temp + Damage registers + Expenses + Daily cash register + Home delivery + Complaints + Missed sales + **Reports hub** are live; run `npm run selftest` for the in-Electron invariant + M8–M16 demonstration suite (**131 checks**). **Phase 2 is complete (M8–M15); Milestone 16 (production readiness) is complete.** Packaged NSIS installer re-verified via `npm run build` → `release/Medical Agency-Setup-1.0.0.exe`.

Reports hub (`/reports`, `reportService` + `report:sales|purchases|inventory|gst`): each report pre-resolves to a `{columns, rows[][]}` cell matrix shared by the on-screen table and the shared exporter (`register:export`). GST is **captured & reported, not filed** — output tax by rate from invoice lines; **estimated** input tax/ITC is derived (product `gstRatePercent` × purchase line value, not a stored purchase-GST split); credit-note/ITC-reversal totals from RECEIVED goods-return credit notes. e-filing/IRP stays V2.

## Milestone 16 — Production readiness (RBAC, users, import, batch history) — COMPLETE
Brought the app to commercial-deployment ready. Same architecture; no breaking changes. Self-test **131/131** (`npm run selftest`). Full write-up: `docs/m16-production-readiness.md`; operator docs `DEPLOYMENT.md` / `USER_ROLES.md` / `IMPORT_GUIDE.md` / `BACKUP_RECOVERY.md`.
- **RBAC (Admin/Worker)** enforced in **three layers** from one source of truth `shared/permissions.ts` (`isChannelAllowed` / `isRouteAllowed`): UI (sidebar `worker` flag + `<AdminGuard>` routes), IPC channel gate in `registry.ts` (**deny-by-default**), and service `requireAdmin()` guards. Add a new channel to `WORKER_CHANNELS` only if a worker should call it; otherwise it is admin-only automatically. When adding an admin-only service method, call `requireAdmin()` AND keep its channel out of `WORKER_CHANNELS`.
- **Workers** can: bill sales + view/reprint invoices (not cancel), view catalogue/contacts/inventory, run home deliveries/complaints/missed-sales, record fridge temps. Everything else is admin-only.
- `User` += `isActive`, `lastLoginAt`; `role` default now `WORKER` (bootstrap creates ADMIN). Login rejects disabled accounts + stamps `lastLoginAt`. Migration `20260609140000_m16_rbac_user_mgmt`.
- **User management** (`/users`, `userService`): create/edit/disable/reset-password/change-role. **Never delete users** (disable). **Never disable/demote the last active admin** (lockout protection).
- **CSV import** (`/import`, `importService`): products/customers/suppliers; offline dependency-free parser; template + preview (error report + duplicate detection vs DB & within file) + **all-or-nothing** transactional commit. (Native `.xlsx` is V2 — Excel "Save As CSV".)
- **Batch history** (`/batches/history`, `batchHistoryService`): initial vs current qty + chronological movement timeline from the append-only audit log; filters + export. Admin-only.
- Self-test additions: `runM16Demos` (RBAC gate + service rejection + user-mgmt rules + import all-or-nothing + batch trace) and `runM16E2E` (production-validation scenario). The core self-test now signs in a throwaway admin (invoice cancel is admin-gated) and the M8 restore re-authenticates (restore is admin-gated).

Cash-register money rule: the daily cash register's **cash sales** auto total = `amountReceived` on **ACTIVE** invoices with `paymentMode='CASH'` for that day; **cash expenses** auto total = `Expense.amount` with `paymentMode='CASH'` for that day. `expectedClosing = openingCash + cashSales − cashExpenses + otherInflow − otherOutflow`; `variance = actualClosing − expectedClosing`. Auto totals are computed live while a day is OPEN and **snapshotted** when CLOSED.

## Skills (in `.claude/skills/`) — apply automatically
- **`prisma-electron-offline`** — Prisma rust-free + better-sqlite3, main-process/IPC wiring, packaging. Use when touching DB setup, Electron main/preload, or build config.
- **`inventory-invariants`** — the stock/FEFO/transaction/audit rules above (incl. `EXPIRY_RETURN`/`DAMAGE_WRITEOFF`). Use when touching any code that moves stock.
- **`india-gst-invoice`** — invoice pricing, tax, layout. Use when touching invoicing.
- **`india-statutory-registers`** — append-only/retention, `createdBy`, date-range export, H1 fields, fridge 2–8°C AM/PM, expiry-return ITC/credit-note. Use when building any drug-inspector-facing register.
- Plus official **test-driven-development** (write tests first for the invariants) and **systematic-debugging** (for native-module/packaging issues).

## MCP servers (`.mcp.json`, project scope)
- **context7** — pull current, version-specific docs for Prisma 7 / Electron / better-sqlite3 instead of relying on memory. Use whenever wiring these.
- **sqlite** — inspect `./prisma/dev.db` to verify stock math, FEFO, GST totals, invoice numbering, and audit append-only after running a flow.
- **github** (optional) — only if managing issues/PRs/CI.

## Commands
```bash
npm run dev            # run app in dev
npm run selftest       # build + run in-Electron self-test (invariants + M8 demos) -> selftest-result.log
npm run build          # build Windows installer (electron-builder, NSIS) — empty DB (go-live)
npm run build:demo     # same installer PRE-SEEDED with sample data for client testing (see SEED_DATA.md)
npx electron-rebuild   # rebuild better-sqlite3 for Electron ABI (also postinstall)
npx prisma generate    # regenerate client after schema changes
claude mcp list        # verify MCP servers are connected
```

## Definition of done for any change
- Compiles with strict TS, no `any`, no unhandled rejections.
- `npm run dev` runs and the feature is manually testable.
- Any stock-changing path is transactional and writes an audit entry.
- For invoice/stock changes: verified against the DB (sqlite MCP) — stock non-negative, FEFO correct, GST lines sum right, audit rows present and unaltered.
- Destructive/irreversible actions have confirm dialogs; errors surface clearly (esp. "insufficient stock", "cannot delete — transactions exist").

## Do NOT
- Access the DB from the renderer, or expose Prisma over IPC raw.
- Write `Product.currentStock` directly from a delta (recompute from batches only).
- Mutate or delete audit-log rows; hard-delete batches; delete cancelled invoices.
- Ship or generate a Prisma Rust engine binary.
- Build V2 features: barcode scanner, thermal printer, GST e-filing/IRP e-invoicing, **granular/custom roles beyond Admin/Worker**, multi-branch, cloud backup/sync, mobile app, WhatsApp sharing, purchase orders, credit collection, native `.xlsx` import (CSV import shipped in M16), update-existing-records on import. (Leave data hooks only.)
- Add network calls, telemetry, or remote assets.