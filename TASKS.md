# Build Plan & Task Tracker — Medical Agency Inventory & Billing (V1)

> Living document. Status is updated after **every** completed task.
> Legend: `[ ]` todo · `[~]` in progress · `[x]` done · `[!]` blocked

**Last updated:** 2026-06-09 — V1 (M0–M7) + Phase 2 (M8–M15) + **Milestone 16 (production readiness: RBAC, user management, CSV import, batch history) COMPLETE**. Self-test **131/131** (`npm run selftest`). NSIS installer re-verified.
**Installer produced & verified:** `release/Medical Agency-Setup-1.0.0.exe` (NSIS, 114 MB) — re-verified after Milestone 16 via `npm run build`.

---

## Guiding principle
Build a **vertical slice first** (scaffold → DB → IPC → one screen), confirm it compiles, runs
(`npm run dev`) and packages, *then* widen. Stock & money correctness outrank everything.

---

## Milestone 0 — Tooling setup  ✅ DONE
- [x] 0.1 Create `.mcp.json` (project scope): context7, sqlite
- [x] 0.2 Create skill `.claude/skills/prisma-electron-offline/SKILL.md`
- [x] 0.3 Create skill `.claude/skills/inventory-invariants/SKILL.md`
- [x] 0.4 Create skill `.claude/skills/india-gst-invoice/SKILL.md`
- [x] 0.5 Official TDD & systematic-debugging skills referenced in CLAUDE.md
- [x] 0.6 Root `CLAUDE.md` present and accurate (exists as Claude.md)

## Milestone 1 — Scaffold + DB vertical slice  ✅ DONE
- [x] 1.1 `package.json` + deps (electron 41.7.1, electron-vite, react 19, ts 6, prisma 7.8, better-sqlite3, zod)
- [x] 1.2 TS config (strict), electron-vite config, tailwind v4, vite renderer
- [x] 1.3 Prisma schema (rust-free generator + better-sqlite3 adapter) — full V1 data model
- [x] 1.4 Generate Prisma client; verified NO Rust query-engine binary in output
- [x] 1.5 Electron main: app lifecycle, window, DB at userData, runtime migration applier (verified: migration applied at runtime)
- [x] 1.6 Preload + contextBridge + typed IPC wrapper (contextIsolation/sandbox)
- [x] 1.7 DB connection module (PrismaBetterSqlite3 adapter) + repository base
- [x] 1.8 Round-trip wired: Product repo → service → IPC → React Products screen (CRUD + search)
- [x] 1.9 prebuild-based native rebuild (no compiler); asarUnpack + electron-builder NSIS config
- [x] 1.10 Packaged build verified (win-unpacked launches, native module loads, migrations idempotent). Full NSIS installer via `npm run build`.
- [x] 1.11 reconcileStock() implemented + runs on startup

> Verified launch log: runtime migration applied → admin + sample data seeded → window created.
> better-sqlite3 loads under Electron, Prisma rust-free adapter works, IPC bootstrapped.

> Native-module note: this machine has no VS C++ toolchain. Solved by pinning
> **Electron 41.7.1** (ABI 145) and fetching better-sqlite3's published **prebuilt**
> binary via `scripts/rebuild-native.mjs` (prebuild-install) instead of compiling.

## Milestone 2 — Auth + Settings + Product Master + Batches
- [ ] 2.1 Auth: login, change password, session gate  **(PENDING — admin is seeded; no login gate yet)**
- [x] 2.2 Settings module (agency info, GSTIN, drug licence, invoice prefix/start)
- [x] 2.3 Product Master CRUD + search/filter (incl. HSN + gstRatePercent)
- [~] 2.4 Batches: created via purchases, total = SUM(batch.qty), shown in expiry/inventory. Dedicated batch-history screen pending.

## Milestone 3 — Suppliers + Customers + Purchase Entry  ✅
- [x] 3.1 Supplier CRUD (+ purchases query)
- [x] 3.2 Customer CRUD + outstanding balance + type (+ invoices query)
- [x] 3.3 Purchase entry: lines → create/append batches → recompute stock → audit (1 txn)
- [x] 3.4 Delete purchase (reverse additions, blocked if would go negative) + audit

## Milestone 4 — Sales/Billing + Invoice Management  ✅
- [x] 4.1 Sales screen: customer, product lines, live stock + price, live preview
- [x] 4.2 Save sale: FEFO deduction, recompute stock, invoice+lines, audit (1 txn) — verified
- [x] 4.3 Gapless invoice numbering inside save txn — verified
- [x] 4.4 Per-line GST (CGST/SGST vs IGST), tax summary by rate — verified
- [x] 4.5 Invoice PDF (local printToPDF) — Rule 46 fields, batch/expiry/MRP/HSN, total in words
- [x] 4.6 Invoice management: view/search/reprint/cancel (restore stock + audit) — verified

## Milestone 5 — Inventory, Low Stock, Expiry, Dashboard, Global Search
- [x] 5.1 Inventory list + filters (all/low/out) + instant search
- [x] 5.2 Low stock alerts (currentStock <= minimumStockLevel)
- [x] 5.3 Expiry mgmt (expired / 30 / 60 / 90 days)
- [x] 5.4 Dashboard cards + quick actions (clickable to filtered lists)
- [x] 5.5 Global search across products/customers/suppliers/invoices — delivered by M8.7 (`search:global`, Ctrl/⌘-K palette)

## Milestone 6 — Reports + Backup
- [x] 6.1 Reports: sales / purchases / inventory / expiry (+ CSV/PDF export) — delivered by the M15 Reports hub (`/reports`)
- [x] 6.2 Backup now (ZIP of DB) + restore (file picker) + auto daily backup (keep last N) — verified: auto backup created on launch

## Milestone 7 — Hardening
- [x] 7.1 Unit tests for GST/FEFO/money + in-Electron self-test (no-negative, FEFO, cancel-restore, audit, numbering) — ALL PASS
- [x] 7.2 reconcileStock manual action (Settings) + on startup
- [x] 7.3 README (dev, build installer, DB/backup locations, runtime migrations, V2 note)
- [x] 7.4 Packaging verified via win-unpacked launch (full NSIS via `npm run build`)

### Verified by `MEDAGENCY_SELFTEST=1` (real DB, through Electron)
stock 240→230 on sale · FEFO from earliest batch · SALE_CREATED audit · gapless invoice no ·
positive GST · cancel restores to 240 · invoice kept CANCELLED · SALE_CANCELLED audit ·
over-sell rejected · stock unchanged after rejection.

### Still PENDING for full V1
Auth login gate ✅ (M8.1) · global search ✅ (M8.7) · reports ✅ (M15) · backup UI ✅. Only the **dedicated batch-history screen** (M2.4) remains nice-to-have (batches are already shown in expiry/inventory).

---

# Phase 2 — Statutory & Operational Registers

> Extends V1. Same architecture & invariants (batches = source of truth, one txn per stock move,
> append-only audit log, fully offline). Client-required scope — **registers are required features,
> not future enhancements.** Build order: **8 → 9 → 10 → 11 → 12 → 13 → 14 → 15.**
> **Last updated:** 2026-06-09 — Phase 2: **Milestones 8–15 COMPLETE & self-tested** (78/78 in `npm run selftest`). M13 Expenses + Daily cash register, M14 Home delivery + Complaint + Missed sales, M15 Reports hub + GST summary all live. **All Phase 2 milestones done.** Packaged NSIS installer re-verified via `npm run build`.

## Cross-cutting production-grade rules (apply to every register)
1. Statutory registers (H1, expiry/return, fridge log) are **append-only & retention-aware** — never edit/delete a row; corrections are new rows referencing the original (`correctsEntryId`); ≥3-year retention, never auto-purge inside that window.
2. Every statutory/financial entry stamps **`createdBy` (userId) + `createdAt`** — depends on the auth gate (8.1) landing first.
3. **One shared `RegisterExport`** service does date-range PDF + Excel/CSV for all registers (no per-module exporters).
4. Stock-removing registers (expiry-return, damage) obey inventory invariants: **mutate batch → recompute `currentStock` from batch sum → write audit → commit**, one SQLite txn, never negative, never hard-delete the batch.
5. **Offline attachments** under `userData/attachments/…` (never base64-in-DB, never network). Backup ZIP must include this folder.
6. Money ledger isolated from stock logic. **Money representation: see decision P2-1 below.**
7. GST data is **captured, not filed** (credit-note / ITC-reversal figures recorded & reported; e-filing stays V2).

## Milestone 8 — Foundations & prerequisites  ✅ DONE (verified via `npm run selftest`)
- [x] 8.1 **Auth login gate**: `authService` (login/logout/changePassword/status) over `User` + bcryptjs; production first-run admin bootstrap (`ensureAdminBootstrap`, every launch); `auth:*` handlers; main-process session (`currentUser`) + `getCurrentUserId()`/`requireUserId()` for `createdBy`; renderer `AuthProvider`+`AuthGate` (login blocks shell, forced change-password on `mustChangePassword`, sign-out in shell).
- [x] 8.2 Product schedule flags (`isScheduleH/H1/X`) + cold-chain (`requiresColdChain`, `storageMin/MaxTempC?`) — schema, migration `20260608120000_phase2_product_flags`, DTO, validation, ProductForm UI.
- [x] 8.3 Invoice `paymentMode` (CASH|UPI|BANK|CREDIT|MIXED) + `amountReceived` — schema, migration `20260608120100_phase2_invoice_payment`, Billing UI; customer outstanding increments by the credit portion on sale and decrements on cancel.
- [x] 8.4 Audit action enum extended: `EXPIRY_RETURN`, `DAMAGE_WRITEOFF` (+ `inventory-invariants` skill updated).
- [x] 8.5 **Shared `RegisterExport` service** (`register:export` IPC + renderer `exportRegister` helper): pre-resolved table → local PDF (printToPDF, agency header, landscape when wide) or CSV (BOM, Excel-safe). First consumer: Invoices "Export PDF/Excel" (Sales register).
- [x] 8.6 `attachmentService` stores files under `userData/attachments/<category>/<uuid.ext>` (path-traversal guarded, no base64, no network); `attachment:pick/open/reveal` IPC; backup ZIP now includes the attachments folder; restore preserves subpaths + validates.
- [x] 8.7 Global search across products/customers/suppliers/invoices (`search:global`); command-palette modal (Ctrl/⌘-K + sidebar button); `items[]` shape extensible for H1/complaints/deliveries.
- [x] 8.D Demonstrations (all PASS in `selftest-result.log`): admin bootstrap + wrong/right password + mustChangePassword; `getCurrentUserId`/`requireUserId` attribution + throws-when-signed-out; attachment stored + included in backup zip + restore round-trip; CSV + PDF export rendered locally. Run with `npm run selftest`.

## Milestone 9 — Schedule H1 register  ✅ DONE (verified via `npm run selftest`)
- [x] 9.1 `isScheduleH1` drives detection: an H1 product on a sale line **requires** H1 capture before save (Billing shows a "Schedule H1 — prescription required" panel; Save is disabled + blocked until captured).
- [x] 9.2 `H1CaptureModal` in Sales: prescriber name/address/reg-no/phone, patient name/address/phone, drug + qty (auto), supply date (= invoice date), optional prescription scan → `attachment:pick('prescriptions')`.
- [x] 9.3 On save: `createH1EntriesInTx` writes `H1RegisterEntry` rows linked to invoice/line **in the same sale txn**, stamped `createdBy = requireUserId()`; missing details throw → whole sale rolls back (verified: stock unchanged).
- [x] 9.4 H1 Register screen (`/registers/h1`, "Registers" nav): list + filter by date/patient/prescriber/drug; append-only; corrections shown as linked rows; prescription scan opens via `attachment:open`.
- [x] 9.5 Retention banner (≥3 years) + "Export PDF/Excel" (Annexure-IV-style columns) via shared `exportRegister`.
- [x] 9.6 Cancel invoice with H1 lines: originals **retained** (never deleted); `voidH1EntriesForInvoiceInTx` appends a linked void correction (`correctsEntryId`), in the cancel txn (verified).

### Also in this batch
- [x] **Discount-as-percentage**: per-line discount is now entered as a **percent** (Billing "Disc %"), resolved to rupees server-side (`qty*price*pct/100`); `InvoiceLineItem.discountPercent` added (migration `20260608120200_invoice_line_discount_percent`), surfaced in preview/PDF/DTO.
- [x] **Backup `-shm` fix**: the SQLite `-shm` shared-memory file is no longer zipped/restored (memory-mapped + Windows-locked; auto-rebuilt from db/-wal). Fixes a restore failure surfaced by the self-test.

## Milestone 10 — Expiry/Return register + credit note  ✅ DONE (verified via `npm run selftest`)
- [x] 10.1 `GoodsReturnModal` from the Expiry list: Return-to-supplier / Destroyed / Write-off; qty ≤ batch qty; supplier required for returns.
- [x] 10.2 `goodsReturnService.create` (one txn): deduct batch → recompute stock → `EXPIRY_RETURN` audit → `GoodsReturn` row; `createdBy` stamped; never negative (verified).
- [x] 10.3 Credit-note capture (`CreditNoteModal` / `attachCreditNote`): ref + date + amount + ITC-reversal (informational); status `AWAITING`→`RECEIVED`. Stock fields stay immutable; only credit-note fields update.
- [x] 10.4 Expiry/Return register screen (`/registers/expiry-returns`): date/type/credit-note filters, pending-credit-note follow-ups, date-range PDF/Excel export.
- [x] 10.5 Report (`goodsReturn:report`): stock value removed, recovered-via-credit-note, net loss, pending count — shown as summary stat cards + in export meta.
- Tables landed: `GoodsReturn` (migration `20260608120400_phase2_goods_return`). Regulatory basis recorded in UI: CBIC Circular 72/46/2018-GST.

## Milestone 11 — Refrigerator temperature log  ✅ DONE (verified via `npm run selftest`)
- [x] 11.1 Manage `FridgeUnit`s (name + min/max, default 2–8°C) on the Fridge Log page.
- [x] 11.2 Twice-daily log (`FridgeLogModal` / `logTemp`): current + min + max; auto-computes `withinRange` vs the unit's allowed band; **requires** `excursionAction` when out of range; `recordedBy` stamped; append-only.
- [x] 11.3 Dashboard badge when today's AM/PM readings are missing (`fridge:todayStatus`, also shown on the page as AM/PM "due" chips).
- [x] 11.4 Excursion captures the action taken; the cold-chain note now **links to the Damage register** (wired in M12).
- [x] 11.5 Append-only; date-range PDF/Excel export.
- Tables landed: `FridgeUnit`, `FridgeTempLog` (migration `20260608120500_phase2_fridge_log`). Screen at `/registers/fridge`.

## Milestone 12 — Damage register  ✅ DONE (verified via `npm run selftest`)
- [x] 12.1 Record damage (`DamageModal`): product → in-stock batch picker, qty (≤ batch qty), reason (broken/strip-cut/temp-excursion/other), notes, optional photo → `attachment:pick('damage')`. Also opens preset-batch from the fridge quick-link.
- [x] 12.2 `damageService.create` (one txn): deduct batch → recompute `currentStock` → `DAMAGE_WRITEOFF` audit (`referenceType: DAMAGE`) → `DamageEntry` row; `createdBy` stamped; never negative; never hard-delete the batch (verified).
- [x] 12.3 Damage register screen (`/registers/damage`): date/reason filters, append-only list, shrinkage report (entries / units lost / shrinkage value) as stat cards + export meta, date-range PDF/Excel via shared `exportRegister`.
- [x] 12.4 **M11.4 closed** — fridge log's excursion note now links to the Damage register (`navigate('/registers/damage')`).
- Tables landed: `DamageEntry` (migration `20260608120600_phase2_damage_register`, append-only).

## Milestone 13 — Expenses + Daily cash register  ✅ DONE (verified via `npm run selftest`, 62/62)  *(financial)*
- [x] 13.1 Expense CRUD (rent/electricity/salary/delivery/internet/misc), payment mode (CASH/UPI/BANK), recurring flag, notes — `expenseService` + `expense:*` IPC; `createdBy` stamped; money `Float`+`round2` (P2-1).
- [x] 13.2 Monthly expense view (`/expenses`): `<input type="month">` range, totals by category cards, recurring auto-suggest (recurring items from the prior month not yet logged → one-click add), PDF/Excel export.
- [x] 13.3 Daily cash register (`/cash`): opening cash (defaults to prior closed day's actual close); **auto** cash sales (cash received on CASH invoices that day) + **auto** cash expenses (CASH expenses that day); other in/out; live computed expected closing; entered actual; variance highlighted (red when ≠ 0).
- [x] 13.4 "Close day" snapshots auto totals + locks the row; reopen appends a stamped append-only correction note; month-range history list + summary report + export.
- Tables landed: `Expense`, `CashRegisterDay` (migration `20260609120000_phase2_expenses_cash_register`). Cash sales = `amountReceived` on ACTIVE `paymentMode='CASH'` invoices (MIXED excluded — split is ambiguous).

## Milestone 14 — Home delivery + Complaint + Missed sales  ✅ DONE (verified via `npm run selftest`, 71/71)  *(operational)*
- [x] 14.1 Home delivery (`/delivery`): from invoice or standalone (invoice/customer link pre-fills recipient+address); customer/address/person/charge; status PENDING→DISPATCHED→DELIVERED/FAILED (auto `dispatchedAt`/`deliveredAt`; FAILED requires a reason); optional proof photo → `attachment:pick('delivery')`, viewable via `attachment:open`; list + status/date/search filters + export.
- [x] 14.2 Complaint register (`/complaints`): type (quality/service/billing/delivery/other), customer/invoice link, description, status OPEN→IN_PROGRESS→RESOLVED (RESOLVED requires a resolution + stamps `resolvedAt`), `handledBy`; list + type/status/date/search filters + export.
- [x] 14.3 Missed sales (`/missed-sales`): quick capture (product text/strength/qty/customer/date/reason), optional catalogue product link, status OPEN→ORDERED(purchase suggested)→FULFILLED / DROPPED; **most-missed report** (case-insensitive grouping by product+strength, ranked by occurrences) + export.
- Tables landed: `HomeDelivery`, `Complaint`, `MissedSale` (migration `20260609130000_phase2_delivery_complaint_missed`). All editable operational ledgers, `createdBy` stamped.

## Milestone 15 — Reports completion + hardening  ✅ DONE (verified via `npm run selftest`, 78/78)  *(completes V1 M6.1, M7)*
- [x] 15.1 Reports hub (`/reports`): Sales / GST summary / Purchases / Inventory / Expiry-Return / Damage / Expenses / Cash, switchable tabs + month range; each pre-resolves to a cell matrix shared by the on-screen table and the shared exporter (PDF/Excel). New `reportService` (`report:sales|purchases|inventory|gst`) + reuse of existing register report IPCs.
- [x] 15.2 GST-oriented summaries (`report:gst`): output tax by rate (from invoice lines), estimated input tax/ITC (derived: product GST rate × purchase value), credit-note + ITC-reversal totals (from RECEIVED goods-return credit notes), net output tax — **data only, captured not filed** (e-filing/IRP stays V2).
- [x] 15.3 Tests (`runM15Demos` + the pre-existing M8–M14 suites): sales/GST report totals match the invoice; output-tax-by-rate populated; net = output − estimated input; inventory rows sum to total stock value; **reconcileStock rebuilds currentStock from batch sum** (unaffected by sales/returns/damage). H1-blocked-when-missing/cancel-keeps-H1 (M9), expiry-return & damage deduct/never-negative/audit (M10/M12), cash-day auto totals (M13) already covered.
- [x] 15.4 Packaged NSIS installer re-verified via `npm run build` (typecheck + electron-vite build + electron-builder NSIS); attachments-folder + backup-with-attachments round-trip proven by the M8 self-test demos (file in zip + restore round-trip).

## Phase 2 schema additions (do before the modules that use them)
- **Product** += `isScheduleH/H1/X`, `requiresColdChain`, `storageMin/MaxTempC?`.
- **Invoice** += `paymentMode`, `amountReceived`.
- **Audit enum** += `EXPIRY_RETURN`, `DAMAGE_WRITEOFF`.
- **New tables** (UUID PK, `createdAt`/`updatedAt`, `createdBy`): `H1RegisterEntry`*✓, `GoodsReturn`*✓, `DamageEntry`*✓, `FridgeUnit`✓, `FridgeTempLog`*✓, `Expense`✓, `CashRegisterDay`✓, `MissedSale`✓, `HomeDelivery`✓, `Complaint`✓. (* = append-only, ✓ = landed.) **All Phase 2 tables landed.** One migration per logical group, applied via the runtime migrator.

## Phase 2 skills / CLAUDE.md updates (during M8 / as modules land)
- New skill `.claude/skills/india-statutory-registers/SKILL.md` (append-only + ≥3yr retention + createdBy/createdAt + date-range export; H1 mandatory fields; fridge 2–8°C AM/PM; expiry returns reverse ITC + credit note per CBIC Circular 72/46/2018-GST).
- Extend `inventory-invariants` skill with `EXPIRY_RETURN` / `DAMAGE_WRITEOFF`.
- Update `CLAUDE.md`: new tables, audit actions, product schedule/cold-chain flags, invoice payment fields, attachments-in-backup, "statutory registers are append-only & retained 3 years."

---

# Milestone 16 — Production Readiness, RBAC, User Management & Data Migration  ✅ DONE

> Brings the app from feature-complete to commercial-deployment ready. Same architecture
> (Repository → Service → IPC → React), strict TS, fully offline, no breaking changes.
> **Verified via `npm run selftest` — 131/131 checks (was 78).** Full technical write-up:
> `docs/m16-production-readiness.md`. Operator docs: `DEPLOYMENT.md`, `USER_ROLES.md`,
> `IMPORT_GUIDE.md`, `BACKUP_RECOVERY.md`.

## M16.1 — RBAC (ADMIN / WORKER)  ✅
- [x] `UserRole` = ADMIN | WORKER (String per project enum convention); `User.role` default WORKER, + `isActive`, + `lastLoginAt` (migration `20260609140000_m16_rbac_user_mgmt`).
- [x] Single source of truth `shared/permissions.ts` (`WORKER_CHANNELS`, `PUBLIC_CHANNELS`, `WORKER_ROUTES`, `isChannelAllowed`, `isRouteAllowed`).
- [x] **Three-layer enforcement**: UI (sidebar `worker` flag + `<AdminGuard>` routes) · IPC channel gate in `registry.ts` (deny-by-default) · service `requireAdmin()` guards.
- [x] `authService`: `getCurrentUser`, `requireAdmin`; `login` stamps `lastLoginAt` + rejects disabled accounts (`AUTH_DISABLED`).
- [x] Worker sidebar limited to Dashboard · Sales (New Sale + Invoices) · Inventory · Customers · Home Delivery · Complaints · Missed Sales · Fridge Temp Log. Invoice "Cancel" hidden for workers.

## M16.2 — User Management (`/users`, admin-only)  ✅
- [x] `userService` list/create/update/resetPassword (+ disable/enable, change role). UI `UsersPage` + `UserModal` + reset-password modal.
- [x] Rules: **no delete** (disable instead); **last active admin cannot be disabled/demoted**; username uniqueness; bcrypt; force-password-change; last-login shown.

## M16.3 — CSV Import (products / customers / suppliers, admin-only)  ✅
- [x] `importService` — dependency-free offline CSV parser; `template` / `pickFile` / `parse` / `commit`.
- [x] Download template, preview with **error report + duplicate detection** (vs DB + within file), **all-or-nothing** transactional commit (never partial). UI `ImportPage`.
- [x] Decision: **CSV** (Excel → Save As CSV) keeps the app offline & dependency-free and round-trips with the existing CSV export. Native `.xlsx` is V2.

## M16.4 — Batch History (`/batches/history`, admin-only)  ✅
- [x] `batchHistoryService` — `history` (initial vs current qty, purchase date, expiry) + `timeline` (chronological movements from the append-only audit log). Filters (product / batch / date range) + PDF/Excel export. UI `BatchHistoryPage`.

## M16.5 / M16.6 — Permission + production-validation self-tests  ✅
- [x] `runM16Demos`: channel-gate (worker allowed/blocked, admin all, no-session public-only), **service rejection** for worker (cancel/restore/expenses/cash/settings/user-create/GST/product/purchase), user-mgmt rules, disabled-login, import all-or-nothing, batch-history trace.
- [x] `runM16E2E`: product → purchase → sale (FEFO) → expense → cash → delivery → complaint → missed sale → backup → reconcile (stock = batch sum, never negative), full cleanup.
- [x] Target 90+ checks — **achieved 131/131**.

## M16 — Deployment readiness  ✅
- [x] `DEPLOYMENT.md`, `USER_ROLES.md`, `IMPORT_GUIDE.md`, `BACKUP_RECOVERY.md`, `docs/m16-production-readiness.md` (incl. release notes + V2 backlog).
- [x] Acceptance: typecheck clean · build clean · NSIS packaged (`release/Medical Agency-Setup-1.0.0.exe`) · self-test 131/131 · backup/restore + import + permission tests pass.

---

## Decisions / Notes log
- **P2-1 (Phase 2 money representation — DEFAULT, pending user confirmation):** The Phase 2 note suggests storing financial amounts in **integer paise**. The existing V1 codebase stores **all** money as `Float` rupees rounded via `round2()` (money.ts), and this is battle-tested by the self-test. Introducing integer-paise only for new financial tables would create rupee↔paise conversion boundaries (e.g. `Invoice.grandTotal` rupees vs `CashRegisterDay.cashSalesTotal`), which are themselves a classic money-bug source — the opposite of the intent. **Default decision: keep one representation — `Float` rupees + `round2` — across all new tables too.** Override to paise on request.
- **P2-2:** Auth (M8.1) is a hard prerequisite for all registers (createdBy attribution). User table + bcryptjs + `auth:*` IPC contract + zod schemas already exist; authService/handlers/session/UI + a **production first-run admin bootstrap** still needed (admin is currently created only in dev `seedIfEmpty`).
- Renderer + main bundling via **electron-vite** (configured to use `/electron` + `/src`).
- UI: **Tailwind CSS** (local, no CDN) + lightweight handmade components.
- Prisma generator: `provider = "prisma-client"`, `previewFeatures = ["queryCompiler","driverAdapters"]`, output `src/generated/prisma`.
- DB driver: `@prisma/adapter-better-sqlite3`. Live DB at `app.getPath('userData')/medagency.db`.
- IDs: UUID strings; every table has `createdAt`/`updatedAt`; soft-delete where deletion restricted.
