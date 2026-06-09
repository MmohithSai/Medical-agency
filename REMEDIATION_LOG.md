# Remediation Log

Task tracking + execution updates for the production-readiness remediation.
Process per blocker: dedicated branch → smallest safe fix → automated tests → typecheck/test/selftest/build → update logs. No unrelated fixes combined. No architecture redesign. FEFO / audit / GST / RBAC / schema preserved.

Verification commands:
- `npm run typecheck`
- `npm test` (vitest, `tests/**/*.test.ts`)
- `npm run selftest` (builds + runs in-Electron invariant suite)
- `npm run build` (typecheck + electron-vite build + electron-builder NSIS)

---

## Phase 1 — Audit Validation
- ☑ Independent verification of every finding → `AUDIT_REVIEW.md`.
- Result: 0 false positives; H4 downgraded to PARTIALLY VALID (no stock-integrity break).

## Phase 2 — Release Blockers
- ☑ Critical + High findings ranked into 3 tiers with effort → `RELEASE_BLOCKERS.md`.

## Phase 3 — Remediation

### C1 — Self-test isolation  ·  branch `fix/c1-selftest-isolation`
- **Goal:** `npm run selftest` must never touch the live profile DB and must never delete append-only rows on a real install.
- **Fix implemented (smallest safe change, no behavior change to the suite itself):**
  1. New pure helper `electron/lib/selftestGuard.ts` → `isSelfTestUserDataIsolated(expected, actual)` (path-only, unit-testable).
  2. `scripts/selftest.mjs`: creates a disposable temp dir (`mkdtempSync`), launches Electron with `--user-data-dir=<temp>` (redirects `app.getPath('userData')`) **and** `MEDAGENCY_SELFTEST_USERDATA=<temp>`, then deletes the temp dir afterwards. The live profile DB is never used.
  3. `electron/main.ts`: on `MEDAGENCY_SELFTEST=1`, refuses (logs + `app.exit(2)`) unless the active `userData` matches the disposable env path — blocks any accidental live-DB run *before* `bootstrap()` touches the DB.
  4. `electron/services/selftest.ts`: defense-in-depth — `runSelfTest()` aborts immediately (no mutations) if userData isn't the disposable one.
- **Tests added:** `tests/selftestGuard.test.ts` (5 cases: same path, path normalization, divergent live path, missing env, missing actual).
- **Invariants preserved:** No change to FEFO/audit/GST/RBAC/schema. The suite logic is untouched; only *where* it runs is isolated.
- **Commands:**
  - `npm run typecheck` → ✅ pass
  - `npm test` → ✅ 15/15 (10 existing + 5 new)
  - `npm run selftest` → ✅ ALL PASSED (132 checks) against a disposable temp userData
  - `npm run build` → ✅ NSIS installer built (`release/Medical Agency-Setup-1.0.0.exe`)
- **Status:** ☑ Done — committed on `fix/c1-selftest-isolation`.

### C2 + C3 — Atomic restore + ZIP allowlist  ·  branch `fix/c2-c3-restore-atomic-allowlist`
- **Goal:** restore must be atomic with rollback (C2) and must reject untrusted/unknown ZIP entries (C3) — without breaking existing backups (no required manifest).
- **Fix implemented:**
  1. New pure validator `electron/lib/restoreValidation.ts`: `classifyRestoreEntry()` + `planRestore()`. Allowlist = `medagency.db`, optional `medagency.db-wal`, and `attachments/<known-category>/<file-with-allowed-ext>`. Rejects `..`, absolute paths, drive prefixes, backslashes, unknown categories/extensions, wrong depth, duplicate DB, missing DB, and any unknown top-level entry.
  2. `backupService.restore()` rewritten — flow: validate (C3) → extract to a disposable **staging** temp dir → SQLite `integrity_check` + `_migrations`-table "is-our-DB" sanity check (C2) → pre-restore safety backup of current live state → `disconnectPrisma()` → **move-aside swap** (current DB/WAL/SHM + attachments moved to a rollback temp, staged files moved in) with **full rollback** if any step throws → reconnect + `reconcileStock()`. Attachments are only replaced when the backup actually carried them (a DB-only backup never wipes the live store).
  3. New helper `assertStagedDbHealthy()` opens the staged DB read-only and throws on a failed integrity check or a non-Medical-Agency DB.
- **Compatibility:** No manifest is required, so all existing/auto-daily backups still restore. Manifest + checksums noted as a future hardening (deferred — would break old backups).
- **Tests added:** `tests/restoreValidation.test.ts` (14 cases: traversal/absolute/drive/backslash rejection, category/ext allowlist, depth, duplicate/missing DB, valid DB-only and DB+WAL+attachments plans).
- **Invariants preserved:** FEFO/audit/GST/RBAC/schema untouched; `requireAdmin()` still gates restore; reconcileStock still runs post-restore.
- **Commands:**
  - `npm run typecheck` → ✅ pass
  - `npm test` → ✅ 29/29 (15 + 14 new)
  - `npm run selftest` → ✅ ALL PASSED; backup→delete→restore round-trip (incl. attachment) passes through the new atomic path
  - `npm run build` → ✅ NSIS installer built
- **Status:** ☑ Done — committed on `fix/c2-c3-restore-atomic-allowlist`.

### C4 — Invoice PDF buyer fields  ·  branch `fix/c4-invoice-pdf-buyer-fields`
- **Goal:** the printed/saved invoice must carry Rule-46 buyer fields (address, GSTIN, drug-license, state code, phone), not just the customer name.
- **Fix implemented (additive, no schema change — buyer data already exists on `Customer`):**
  1. `shared/dto.ts`: added `customerAddress / customerGstNumber / customerDrugLicenseNumber / customerStateCode / customerPhone` to `InvoiceDTO`.
  2. `saleService.toInvoiceDTO()`: populates them from the already-joined `inv.customer`. `planToPreviewDTO()` now takes the loaded customer and fills the same fields (empty for walk-in).
  3. New pure helper `electron/lib/invoiceBuyerBlock.ts` (`buyerBlock`) renders the Bill-To block, skipping absent optional fields and HTML-escaping all values. `invoicePdf.ts` uses it.
- **Tests added:** `tests/invoiceBuyerBlock.test.ts` (3 cases: all fields rendered, walk-in skips empty labels, HTML-escaping/injection guard).
- **Invariants preserved:** No DB/schema change; GST split logic untouched; the buyer block is presentation-only.
- **Commands:**
  - `npm run typecheck` → ✅ pass
  - `npm test` → ✅ 32/32 (3 new)
  - `npm run selftest` → ✅ ALL PASSED
  - `npm run build` → ✅ NSIS installer built
- **Status:** ☑ Done — committed on `fix/c4-invoice-pdf-buyer-fields`.

### H1 — Date-range normalization  ·  branch `fix/h1-date-range-normalization`
- **Goal:** every server-side date-range filter must include the whole `to` day, regardless of caller format (bare `YYYY-MM-DD` from register screens, or full ISO from the reports hub).
- **Fix implemented:**
  1. New pure helper `electron/lib/dateRange.ts`: `startOfLocalDay` / `endOfLocalDay` / `dateRangeFromInput(from, to)` → `{ gte, lte }`. Interprets the leading `YYYY-MM-DD` as a LOCAL calendar date (offline single-timezone IST deployment) and returns local 00:00:00.000 .. 23:59:59.999.
  2. Replaced all **17** `{ gte: new Date(x.from), lte: new Date(x.to) }` filter sites with `dateRangeFromInput(...)` across: reportService (×2), saleService, purchaseService, h1Service, damageService (×2), expenseService (×2), goodsReturnService (×2), missedSaleService (×2), homeDeliveryService, complaintService, batchHistoryService. Verified zero `lte/gte: new Date` remain.
- **Invariants preserved:** no schema/business-rule change; filters are inclusive of the same fields as before, just with correct day boundaries.
- **Commands:**
  - `npm run typecheck` → ✅ pass
  - `npm test` → ✅ 38/38 (6 new date-range cases incl. the late-in-day undercount regression)
  - `npm run selftest` → ✅ ALL PASSED
  - `npm run build` → ✅ NSIS installer built
- **Status:** ☑ Done — committed on `fix/h1-date-range-normalization`. **All Tier-1 (must-fix) blockers complete.**

### H5 — CSV injection  ·  branch `fix/h5-csv-injection`
- **Goal:** exported CSV cells must not execute as spreadsheet formulas when opened in Excel/Sheets.
- **Fix implemented:**
  1. New pure `electron/lib/csv.ts` `csvCell()` — neutralizes string cells whose first char is `= + - @ \t \r` by prefixing `'` (Excel hides the quote; literal text still shows), then applies RFC-4180 quoting. `number`-typed cells emit as plain numbers (never formulas), so numeric columns stay numeric.
  2. `registerExportService.ts` now imports `csvCell` from the shared lib (removed the local quote-only version).
- **Decision:** followed OWASP (neutralize all dangerous leading chars incl. `-`) rather than a leading-`-` heuristic, since `-2+3+cmd` is a valid payload that looks numeric. Negative monetary values passed as formatted strings get the transparent `'` prefix.
- **Tests added:** `tests/csv.test.ts` (8 cases: `=`/`+`/`@`/`-` payloads, classic `=cmd|…!A0`, RFC-4180 quoting, safe text, numbers/empty).
- **Invariants preserved:** export-only presentation change; no data model impact.
- **Commands:**
  - `npm run typecheck` → ✅ pass
  - `npm test` → ✅ 45/45 (8 new)
  - `npm run selftest` → ✅ ALL PASSED
  - `npm run build` → ✅ NSIS installer built
- **Status:** ☑ Done — committed on `fix/h5-csv-injection`.

### H2 — RBAC session revalidation  ·  branch `fix/h2-rbac-session-revalidation`
- **Goal:** a user disabled or demoted by an admin while signed in must lose access immediately, not only after logout/restart.
- **Fix implemented:**
  1. `authService.revalidateSession()`: re-reads the current user from the DB by id; if deleted or `!isActive` → clears the in-memory session and returns null; otherwise refreshes `currentUser` (picks up role/username/flag changes) and returns it.
  2. `registry.ts` IPC gate: for any authenticated session, `await revalidateSession()` and use the fresh role before `isChannelAllowed`. Because the gate refreshes the shared in-memory session, the service-layer `requireAdmin()` guards also see the up-to-date role.
- **Cost:** one local-sqlite read per authenticated IPC call — negligible for a single-user desktop app.
- **Tests added:** in-Electron `runH2Demo` (worker stays valid while active → disabled mid-session is revoked on next request → DB role promotion reflected on revalidation). Unit-level coverage isn't feasible (requires live DB + session); covered via the self-test.
- **Invariants preserved:** RBAC source of truth (`shared/permissions.ts`) unchanged; deny-by-default intact; lockout protection in userService unchanged.
- **Commands:**
  - `npm run typecheck` → ✅ pass
  - `npm test` → ✅ 45/45
  - `npm run selftest` → ✅ ALL PASSED (4 new h2 assertions green)
  - `npm run build` → ✅ NSIS installer built
- **Status:** ☑ Done — committed on `fix/h2-rbac-session-revalidation`.

### H3 — Fatal bootstrap  ·  branch `fix/h3-fatal-bootstrap`
- **Goal:** a failed bootstrap (migrations/DB/settings/reconcile/IPC) must not open the normal renderer against a half-initialised app.
- **Fix implemented:**
  1. New pure helper `electron/lib/bootstrapFailure.ts` (`BOOTSTRAP_FAILURE_TITLE`, `bootstrapFailureMessage`) — operator-facing message (includes the error detail, reassures data is unchanged, suggests restart/restore).
  2. `main.ts`: on `bootstrap()` throw, no longer falls through to `createWindow()`. Instead shows `dialog.showErrorBox(...)` and `app.quit()`. In selftest mode it `app.exit(1)` (no dialog).
- **Tests added:** `tests/bootstrapFailure.test.ts` (3 cases: title, message includes detail + reassurance, non-Error throwables). The fatal control-flow itself is an Electron-lifecycle guard; the success path remains proven by the full selftest booting normally.
- **Invariants preserved:** success path unchanged; no DB/business-rule impact.
- **Commands:**
  - `npm run typecheck` → ✅ pass
  - `npm test` → ✅ 48/48 (3 new)
  - `npm run selftest` → ✅ ALL PASSED (success path still boots)
  - `npm run build` → ✅ NSIS installer built
- **Status:** ☑ Done — committed on `fix/h3-fatal-bootstrap`.

### H6 — PDF window hardening  ·  branch `fix/h6-pdf-window-hardening`
- **Goal:** the hidden BrowserWindows used to render invoice PDFs and register/report exports must be hardened consistently with the main window and must block navigation/new windows.
- **Fix implemented:**
  1. New `electron/lib/printWindow.ts`: `HARDENED_PRINT_WEBPREFERENCES` (offscreen + `sandbox:true`, `nodeIntegration:false`, `contextIsolation:true`) and `hardenPrintWindow(win)` (deny `setWindowOpenHandler` + `will-navigate` preventDefault). Uses a type-only Electron import so it stays unit-testable.
  2. `invoicePdf.ts` and `registerExportService.ts` now create the window with the hardened prefs and call `hardenPrintWindow(win)` (replacing `webPreferences: { offscreen: true }`).
- **Tests added:** `tests/printWindow.test.ts` (2 cases: locked-down prefs object; deny window.open + preventDefault on navigation via a mock win).
- **Invariants preserved:** windows still load only locally-generated `data:` URLs; PDF/CSV output unchanged.
- **Commands:**
  - `npm run typecheck` → ✅ pass
  - `npm test` → ✅ 50/50 (2 new)
  - `npm run selftest` → ✅ ALL PASSED (CSV + PDF render fine through hardened windows)
  - `npm run build` → ✅ NSIS installer built
- **Status:** ☑ Done — committed on `fix/h6-pdf-window-hardening`. **All Tier-1 + Tier-2 blockers complete.**

### H4 — Purchase reversal guard (patch release)  ·  branch `fix/h4-purchase-reversal-guard`
- Status: ☐ Deferred to first patch (Tier 3). PARTIALLY VALID in review — no stock-integrity break (non-negative enforced, `currentStock` always recomputed from batches); residual issue is reversal provenance + `purchasePrice` overwrite on append. Planned fix: block deleting a purchase that appended to an already-used batch when later outbound movements exist; stop overwriting `purchasePrice` on append.
