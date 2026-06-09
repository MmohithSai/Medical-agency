# Audit Review — Independent Verification

Reviewer: Engineering (independent re-verification of `docs/production-readiness-audit-2026-06-09.md`)
Date: 2026-06-09
Method: Each finding was checked against the actual source. No code was modified during this phase.

Verdict legend: **VALID** (claim holds as written) · **PARTIALLY VALID** (real issue, but the claim overstates/misstates part of it) · **FALSE POSITIVE** (claim does not hold).

---

## Critical Findings

### C1 — Self-test mutates the real app database and violates append-only invariants
- **Audit claim:** `npm run selftest` runs against the real DB and deletes audit/statutory/business rows during cleanup.
- **Code evidence:**
  - `electron/services/selftest.ts:1` — header literally states "against the REAL database".
  - `scripts/selftest.mjs:16-21` launches `electron .` with `MEDAGENCY_SELFTEST=1` and **no override of `userData`** — so it uses the live profile DB.
  - `electron/main.ts:76-80` runs the self-test inside `bootstrap()` after the live DB is connected and migrated.
  - Self-test cleanup deletes append-only rows: `inventoryAuditLog.deleteMany` (`selftest.ts:143,187,215,257,341,396,659,732,741,744`), `h1RegisterEntry.deleteMany` (`214,340`), plus invoices, purchases, products, users.
- **Assessment:** **VALID.** The self-test is not isolated from live data and deletes audit/statutory rows, directly contradicting invariant #6 (audit log append-only) and the Phase-2 retention rule.
- **Risk level:** Critical. Operator running the documented validation command can corrupt/erase live statutory + audit data.
- **Recommended action:** Force a disposable `userData` for self-test runs; refuse `MEDAGENCY_SELFTEST=1` unless a test-only path is set; never delete append-only rows on a live DB.

### C2 — Backup restore is not atomic and has no rollback path
- **Audit claim:** `restore()` disconnects Prisma, deletes WAL sidecars, then extracts straight into live `userData` with no staging/validation/integrity-check/rollback.
- **Code evidence:** `electron/services/backupService.ts:81-125`. Sequence: `disconnectPrisma()` → `unlinkSync` of `-wal`/`-shm` → `zip.extractEntryTo(..., dir, ...)` directly into the live dir → `getPrisma()` + `reconcileStock()`. No staging dir, no `PRAGMA integrity_check`, no pre-restore backup, no rollback on failure.
- **Assessment:** **VALID.**
- **Risk level:** Critical. A corrupt/interrupted restore can strand the business with an unusable DB and no recovery.
- **Recommended action:** Stage → validate (entries + `integrity_check`) → snapshot current DB → atomic swap → rollback on failure → require restart.

### C3 — Backup restore extracts untrusted ZIP entries without a strict allowlist
- **Audit claim:** `restore()` iterates `zip.getEntries()` and extracts with no manifest, no expected-filename allowlist, no explicit traversal validation.
- **Code evidence:** `backupService.ts:102-114`. Attachment entries extracted under `attachments/`; **all other entries extracted flat by base name** into `userData` with no name check. No manifest is written by `create()` (`backupService.ts:56-75`) nor validated on restore.
- **Assessment:** **VALID.** (`adm-zip`'s `extractEntryTo` does some traversal guarding, but the restore boundary must not depend on library behavior, and unrelated/unknown entries are silently written.)
- **Risk level:** Critical (security + accidental-overwrite).
- **Recommended action:** Write a manifest on backup; on restore allow only `medagency.db`, optional `medagency.db-wal`, and `attachments/<category>/<file>`; reject `..`, absolute paths, backslashes, drive prefixes, duplicates, unknown top-level entries.

### C4 — Generated invoice PDF is not GST/pharma complete
- **Audit claim:** Buyer block prints only `customerName`; buyer address, GSTIN, drug-license, and state are not rendered.
- **Code evidence:** `electron/services/invoicePdf.ts:94` — `Bill To` renders `esc(inv.customerName)` only. `InvoiceDTO` (`shared/dto.ts:696-719`) carries only `customerId`/`customerName` — **no buyer address/GSTIN/DL/state/phone**, so the data is not even available to the PDF. `CustomerDTO` (`shared/dto.ts:110-124`) does hold all those fields.
- **Assessment:** **VALID.** Rule-46 buyer fields are absent from the printed artifact and from the DTO feeding it.
- **Risk level:** Critical (compliance + customer-facing).
- **Recommended action:** Extend the invoice load (PDF path) with buyer address/GSTIN/DL/state/phone and render them in `Bill To`; add a snapshot test asserting mandatory fields.

---

## High Severity Findings

### H1 — Date filtering excludes most of the selected `to` date in many services
- **Audit claim:** Services use `lte: new Date(q.to)`; a `YYYY-MM-DD` `to` parses to start-of-day, excluding records later that day; reports/registers undercount.
- **Code evidence:** 17 occurrences of `lte: new Date(...to)` across `h1Service.ts:118`, `damageService.ts:100,109`, `expenseService.ts:82,91`, `goodsReturnService.ts:145,156`, `purchaseService.ts:50`, `missedSaleService.ts:69,87`, `reportService.ts:20,178`, `saleService.ts:410`, `homeDeliveryService.ts:102`, `complaintService.ts:92`, `batchHistoryService.ts:59`. Register UIs pass **raw `type="date"` values** (`YYYY-MM-DD`) directly — e.g. `DamageRegisterPage.tsx:98-99`, `ExpiryReturnRegisterPage.tsx:96-97`, `FridgeLogPage.tsx:121-122`. `new Date("2026-06-09")` = UTC-midnight = 05:30 IST, so `lte` drops everything after 05:30 on the `to` day.
- **Assessment:** **VALID.** Real undercount for every register that passes bare dates. The Reports hub (`ReportsPage.tsx:13-14`) sends full local end-of-day ISO, so it is incidentally safe — but the service layer is unsafe regardless of caller, as the audit states.
- **Risk level:** High (statutory/GST/cash undercount).
- **Recommended action:** Central `dateRangeFromInput(from, to)` normalizing to local start/end-of-day; use it in every date-range filter; add same-day range tests.

### H2 — RBAC session remains privileged after user disable or demotion
- **Audit claim:** `requireAdmin()`/`isChannelAllowed()` read only the in-memory session; `userService.update()` changes the DB but does not invalidate/refresh the live session.
- **Code evidence:** `authService.ts:101-121` — `getCurrentUser()`/`requireAdmin()` use only the in-memory `currentUser`. `registry.ts:46-47` gates on `getCurrentUser()?.role`. `userService.update()` (`userService.ts:51-85`) writes role/`isActive` to the DB with no session touch. The session is only refreshed on login/changePassword.
- **Assessment:** **VALID.** A disabled/demoted user keeps privileges until logout/restart.
- **Risk level:** High (emergency revocation / lockout weakening). Mitigating context: single-machine desktop app, so the window is "until next launch" of that one session.
- **Recommended action:** Revalidate `id`/`role`/`isActive` against the DB at the IPC gate (or before privileged calls); clear session + reject if inactive/changed; refresh on self-edit.

### H3 — App opens even after bootstrap, DB, migration, backup, or reconcile failure
- **Audit claim:** `bootstrap()` is wrapped in try/catch; on error it logs and still calls `createWindow()`.
- **Code evidence:** `main.ts:83-94` — `try { await bootstrap() } catch (err) { console.error(...) }` then unconditionally `createWindow()`.
- **Assessment:** **VALID.**
- **Risk level:** High. A failed migration/DB-init still opens the renderer against a half-initialized state.
- **Recommended action:** Treat bootstrap failure as fatal; show a safe error window or quit; do not open the normal renderer.

### H4 — Purchase deletion is not traceable enough for appended batches
- **Audit claim:** Purchases append into `(productId, batchNumber)`; reversal only checks aggregate non-negativity; cannot prove the exact purchased units are unsold; "batch purchase price and expiry metadata can be overwritten on append."
- **Code evidence:** `purchaseService.ts:99-121` — append path updates `quantity` **and overwrites `purchasePrice`** (line 106); **expiry/mfg are NOT updated** on append (kept from original). Reversal `remove()` (`160-208`) pre-checks only `batch.quantity - line.quantity >= 0` (aggregate), then subtracts.
- **Assessment:** **PARTIALLY VALID.** Provenance gap is real (FEFO may have consumed merged units; reversal can't prove which). `purchasePrice` overwrite is real. But "expiry metadata overwritten" is **inaccurate** — expiry is preserved. The core stock invariant is **not** broken: non-negative is enforced and `currentStock` is always recomputed from batches, so stock never goes wrong, only reversal *provenance* is imperfect.
- **Risk level:** Medium (downgraded from High): no data-integrity break, a traceability/cost-accuracy concern.
- **Recommended action:** Disallow deleting a purchase that appended to an already-used batch when outbound movements occurred after it; stop overwriting `purchasePrice` on append (or record per-lot cost). Defer immutable-lot redesign (out of scope per "do not redesign").

### H5 — CSV export is vulnerable to spreadsheet formula injection
- **Audit claim:** CSV cells are quoted but not neutralized when starting with `=`, `+`, `-`, `@`.
- **Code evidence:** `registerExportService.ts:27-30` — `csvCell` only quotes cells containing `",\n\r`; no formula-leading neutralization. Exported fields include user-controlled text (customer names, notes, descriptions).
- **Assessment:** **VALID.**
- **Risk level:** High (CSV/formula injection executes in Excel/Sheets on open).
- **Recommended action:** Prefix dangerous leading chars with `'` (or tab); add tests for `=`, `+`, `-`, `@`.

### H6 — Secondary BrowserWindows for PDF rendering are not explicitly hardened
- **Audit claim:** Hidden PDF/export windows set only `offscreen: true`, not `sandbox`/`nodeIntegration:false`/`contextIsolation:true`/navigation limits.
- **Code evidence:** `invoicePdf.ts:128` and `registerExportService.ts:104` — `new BrowserWindow({ show: false, webPreferences: { offscreen: true } })`. No explicit security options, no `setWindowOpenHandler`/`will-navigate` block.
- **Assessment:** **VALID.** (Exploitability is low — they load only locally-generated, HTML-escaped `data:` URLs — so this is defense-in-depth, not an active hole.)
- **Risk level:** Medium-High (hardening; low live exploitability).
- **Recommended action:** Set `sandbox:true`, `nodeIntegration:false`, `contextIsolation:true`; deny navigation/new windows on these windows.

---

## Medium Severity Findings

### M1 — Interstate GST defaults to intra-state when state codes are missing
- **Audit claim:** `isInterState()` returns false if either state code is missing → silent CGST/SGST instead of IGST.
- **Code evidence:** `gst.ts:36-41` — `if (!a || !c) return false`. Confirmed by `tests/correctness.test.ts:34-35`.
- **Assessment:** **VALID.** Missing customer state silently yields intra-state tax split.
- **Risk level:** Medium (wrong tax jurisdiction on incomplete data).
- **Recommended action:** Require customer state for invoices (or derive from GSTIN); block invoice creation when jurisdiction is indeterminate.

### M2 — Database has limited data-level constraints
- **Audit claim:** No CHECK constraints for non-negative qty/money, GST ranges, enum/role/status validity, stock consistency.
- **Code evidence:** `prisma/schema.prisma` — grep for `CHECK`/`@@check`/`@db.`/`constraint` returns **no matches**. Invariants are service-enforced only.
- **Assessment:** **VALID.**
- **Risk level:** Medium (defense-in-depth; bugs/manual edits can write invalid rows).
- **Recommended action:** Add SQLite CHECK constraints via raw migration SQL where Prisma can't model them; add an integrity-check tool.

### M3 — Import reads entire CSV into memory with no size or row limit
- **Audit claim:** `pickFile()` uses `readFileSync(path,'utf8')`; full matrix/preview in memory.
- **Code evidence:** `importService.ts:270` — `readFileSync(path, 'utf8')`; no size/row guard (grep shows no `maxSize`/limit).
- **Assessment:** **VALID.**
- **Risk level:** Medium (large/malformed file can freeze the app).
- **Recommended action:** Enforce file-size + row-count limits with a clear error; consider streaming later.

### M4 — Worker fridge page exposes admin-only unit controls
- **Audit claim:** Worker UI shows "New unit name"/"Add unit" calling `fridge:createUnit` (admin-only).
- **Code evidence:** `FridgeLogPage.tsx:50,113,116` render the add-unit form + call `fridge:createUnit`; `permissions.ts:44-45` lists only `fridge:listUnits/logTemp/listLogs/todayStatus` for workers — `createUnit` is admin-only. So the call is rejected at the gate, but the control is shown.
- **Assessment:** **VALID.** Not a permission bypass — a confusing dead control for workers.
- **Risk level:** Low-Medium (UX only).
- **Recommended action:** Hide unit management for workers (role check in the page).

### M5 — Modal accessibility is incomplete
- **Audit claim:** No `role="dialog"`, `aria-modal`, title linkage, focus trap, initial focus, focus restoration; overlay click closes.
- **Code evidence:** `Modal.tsx` — no ARIA roles, no focus management; `onMouseDown={onClose}` on overlay (`:29`). Escape **is** handled (`:16-19`).
- **Assessment:** **VALID** (with one nuance: Escape handling exists; the audit didn't claim otherwise).
- **Risk level:** Low-Medium (a11y + accidental dismissal).
- **Recommended action:** Add dialog ARIA + focus trap/restore; reconsider overlay-click-to-close for forms.

---

## Low Severity Findings

### L1 — Installer uses default Electron icon
- **Code evidence:** `electron-builder.yml` defines no `icon` under `win`/`nsis` and no `build/icon.*` is referenced. **VALID.**
- **Risk:** Low (branding). **Action:** add app icon before commercial release.

### L2 — Many screens use unpaginated tables
- **Code evidence:** List pages (invoices, products, customers, audit, batch history, registers) render full result sets; no pagination params in their `list` IPC calls. **VALID.**
- **Risk:** Low now, grows with data. **Action:** add pagination/server-side search later.

### L3 — Product/customer selection uses large native dropdowns
- **Code evidence:** Billing/purchase/delivery selectors use native `<select>`/lists. **VALID.**
- **Risk:** Low (operability at scale). **Action:** searchable async comboboxes (V2-ish).

### L4 — Some destructive actions still use `window.confirm`
- **Code evidence:** `CashRegisterPage.tsx:92,104` use `window.confirm` for close/reopen while a shared `ConfirmDialog` exists elsewhere. **VALID.**
- **Risk:** Low (consistency). **Action:** route through `ConfirmDialog`.

---

## Summary Table

| ID | Verdict | Adjusted Risk |
|----|---------|---------------|
| C1 | VALID | Critical |
| C2 | VALID | Critical |
| C3 | VALID | Critical |
| C4 | VALID | Critical |
| H1 | VALID | High |
| H2 | VALID | High |
| H3 | VALID | High |
| H4 | PARTIALLY VALID | Medium (no stock-integrity break) |
| H5 | VALID | High |
| H6 | VALID | Medium-High (low live exploitability) |
| M1 | VALID | Medium |
| M2 | VALID | Medium |
| M3 | VALID | Medium |
| M4 | VALID | Low-Medium (UX) |
| M5 | VALID | Low-Medium |
| L1 | VALID | Low |
| L2 | VALID | Low |
| L3 | VALID | Low |
| L4 | VALID | Low |

**Net:** No false positives. One overstated finding (H4) downgraded — the stock-correctness invariants it implied are actually intact; the real issue is reversal provenance + `purchasePrice` overwrite. All Critical and most High findings are confirmed and warrant blocking the release.
