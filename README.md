# Medical Agency — Inventory & Billing (V1)

A fully **offline Windows desktop application** for an Indian pharmaceutical distribution
agency: inventory, purchases, sales/billing, batch & expiry tracking, GST-compliant invoicing,
reports and backups. No internet required at runtime.

## Stack
- **Electron 41** + **electron-builder** (NSIS installer)
- **React 19 + TypeScript (strict)** + **Vite 7** (via electron-vite)
- **SQLite** via **Prisma 7 (Rust-free** `prisma-client` generator) + **`@prisma/adapter-better-sqlite3`**
- All DB access lives in the Electron **main** process; the renderer talks to it over typed IPC.

## Develop
```bash
npm install          # installs deps, generates Prisma client, fetches the better-sqlite3 prebuild
npm run dev          # launch the app with hot reload
npm run typecheck    # strict TS check (main + renderer)
npm test             # vitest unit tests (correctness rules)
```
On first dev launch the app seeds sample data and an admin user (**admin / admin123**).

## Build the Windows installer
```bash
npm run build        # typecheck -> electron-vite build -> electron-builder (NSIS)
# Output: release/Medical Agency-Setup-1.0.0.exe
# Unpacked app (for quick checks): npx electron-builder --dir  ->  release/win-unpacked/
```
The installer is a standard NSIS setup that runs on a clean Windows machine with **no dev tools
and no internet**.

### Native module note (important)
`better-sqlite3` is a native module and must match Electron's ABI. This project pins
**Electron 41.7.1** (ABI 145) and fetches better-sqlite3's published **prebuilt** binary via
`scripts/rebuild-native.mjs` (run on `postinstall`) — so **no Visual Studio C++ toolchain is
required**. If you bump Electron to a version without a published prebuild, you will need the
build tools, or pick an Electron version that has one.

## Where things live at runtime
- **Database:** `%APPDATA%/medical-agency/medagency.db` (writable per-user dir, never inside the
  app bundle). Created and migrated on first launch.
- **Backups:** `%APPDATA%/medical-agency/backups/` (manual + automatic daily).

## Runtime migrations
SQL migration files in `prisma/migrations/` are shipped with the app (electron-builder
`extraResources`). On startup the main process applies any **pending** migrations to the live DB
inside a transaction, tracked in a `_migrations` table — no Prisma CLI is needed on the user's
machine. See `electron/db/migrator.ts`.

## Architecture
```
electron/                 main process
  db/         client (Prisma + adapter), runtime migrator, paths
  repositories/           one per aggregate (+ DTO mappers)
  services/               business logic & invariants (stock, sales, purchases, reports)
  ipc/                    typed routed IPC bridge + handlers
  main.ts / preload.ts    lifecycle + contextBridge
shared/                   DTOs, enums, IPC contract, money helpers (used by both sides)
src/                      React renderer (feature-sliced)
prisma/                   schema + migrations
.claude/skills/           project skills encoding the non-obvious invariants
```

### Inventory invariants (the heart of the app)
- **Batch quantities are the single source of truth.** `Product.currentStock` is a cache,
  only ever recomputed from `SUM(batch.quantity)` — never mutated by a delta.
- Every stock op runs in **one transaction**: mutate batches → recompute currentStock →
  write audit → commit.
- **No negative stock.** Sales deduct by **FEFO** (earliest expiry first, never expired).
- **Cancel** restores exact batch quantities; the invoice is marked `CANCELLED`, never deleted.
- **Audit log is append-only.** `reconcileStock()` self-heals cache drift on startup and on demand.

### India GST invoicing
Per-line GST (HSN + rate per product; medicines span 5/12/18%), CGST+SGST intra-state vs IGST
inter-state, agency GSTIN + drug-license number, batch/expiry/MRP per line, tax summary by rate,
amount in words. Local PDF generation (no internet).

## Phase 2 — Statutory & operational registers
Drug-inspector-facing registers built on the same architecture and invariants. **Live:**
Schedule H1 (M9), Expiry/Return + credit note (M10), Refrigerator temperature log (M11), and
the **Damage register (M12)**. Statutory registers are **append-only & retained ≥ 3 years**;
stock-removing registers (expiry-return, damage) follow the one-transaction
mutate→recompute→audit rule; all export via the shared date-range PDF/CSV service; offline
attachments (prescription scans, damage photos) are stored under `userData/attachments/` and
included in backups.

See **[`docs/registers.md`](docs/registers.md)** for the full reference (data models, IPC
contract, service flows, UI, and tests), and `TASKS.md` for build status (M13–M15 pending).
Verified end-to-end by `npm run selftest` — 50 checks, 0 failures.

## V2 — not built (data hooks left in place)
e-invoicing (IRP/IRN/QR — nullable `irn`/`qrCode` fields exist), barcode/thermal-printer support,
multi-user roles, multi-branch, cloud sync, WhatsApp sharing, purchase orders, credit collection.
NPPA price ceilings and mandatory e-invoicing above ₹5 crore turnover are V2 concerns.
