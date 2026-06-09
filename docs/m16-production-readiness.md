# Milestone 16 — Production Readiness, RBAC, User Management & Data Migration

Technical companion to the task tracker (`TASKS.md`) and the operator docs
(`DEPLOYMENT.md`, `USER_ROLES.md`, `IMPORT_GUIDE.md`, `BACKUP_RECOVERY.md`). Built on the
existing architecture — Repository → Service → IPC → React, strict TypeScript, no `any`,
fully offline, DB access in the Electron main process only. No breaking changes.

Verified end-to-end by `npm run selftest` (real DB, through Electron): **131 checks, 0
failures** (was 78). Packaged via `npm run build` → `release/Medical Agency-Setup-1.0.0.exe`.

---

## 16.1 — Role-Based Access Control (RBAC)

Two roles: **ADMIN** (full access) and **WORKER** (restricted). Enforced in **three layers**
(defense in depth) from one source of truth, [`shared/permissions.ts`](../shared/permissions.ts):

1. **UI** — sidebar items carry a `worker` flag; admin-only items are hidden. Admin-only
   routes are wrapped in `<AdminGuard>` (`src/App.tsx`) which renders an "access restricted"
   page if a worker navigates directly.
2. **IPC channel gate** — `registerIpcBridge` (`electron/ipc/registry.ts`) calls
   `isChannelAllowed(channel, role)` before dispatching. Deny-by-default: a channel a worker
   may call must be in `WORKER_CHANNELS`; with no session only `PUBLIC_CHANNELS` are allowed.
3. **Service layer** — admin-only services call `requireAdmin()` (`authService`) and throw
   `FORBIDDEN` even if the first two layers were bypassed.

Guarded services (worker → `FORBIDDEN`): invoice cancel (`saleService.cancel`), purchases
(create/remove), products (create/update/remove), suppliers & customers (create/update/remove),
goods-return (create/credit-note), damage (create), fridge unit (create/update), expenses
(create/update/remove), cash register (getDay/save/close/reopen), reports (sales/purchases/
inventory/gst), settings (update), backup (restore), and all of user management.

Schema: `User.role` default `WORKER` (bootstrap explicitly creates an ADMIN), plus
`User.isActive` and `User.lastLoginAt` — migration
`prisma/migrations/20260609140000_m16_rbac_user_mgmt/`. `login()` now rejects disabled
accounts (`AUTH_DISABLED`) and stamps `lastLoginAt`.

## 16.2 — User Management (`/users`, admin only)

`userService`: `list` / `create` / `update` / `resetPassword` (+ `update {isActive}` to
disable/enable, `update {role}` to change role). Rules:
- **No delete** — users are disabled, never removed (keeps `createdBy` attribution intact).
- **Lockout protection** — the last active admin cannot be disabled or demoted.
- Username uniqueness; bcrypt hashing; `mustChangePassword` forces a reset at next login.

UI: `src/features/users/UsersPage.tsx` + `UserModal.tsx` (create/edit + reset-password modal).

## 16.3 — Data Import (`/import`, admin only)

`importService` with a dependency-free, offline **CSV parser** (RFC-4180-ish: quotes,
embedded commas/newlines, BOM). Kinds: **products / customers / suppliers**.
- `template(kind)` → save a CSV template (headers + example) via a save dialog.
- `pickFile()` → open a CSV and return its text.
- `parse(kind, content)` → `ImportPreview`: per-row validation + duplicate detection
  (against the DB and earlier rows in the file), with `canImport` only when every row is
  valid and non-duplicate.
- `commit(kind, content)` → **all-or-nothing** insert in one `$transaction`; re-validates and
  refuses if anything is invalid (never a partial import). Product codes auto-generate when
  blank, kept unique within the batch and the DB.

UI: `src/features/import/ImportPage.tsx` — type tabs, template download, file picker, preview
table (errors + duplicates highlighted), summary counts, import button gated on `canImport`.

## 16.4 — Batch History (`/batches/history`, admin only)

`batchHistoryService`:
- `history(query)` — batches with product info, **initial quantity** (sum of `PURCHASE_ADDED`
  audit deltas), **current quantity** (`batch.quantity`), purchase date (earliest movement),
  and expiry/expired flag. Filters: product, search (batch/product/code), date range.
- `timeline(batchId)` — the batch plus its chronological movement timeline derived from the
  append-only audit log (PURCHASE / SALE / SALE_CANCELLED / EXPIRY_RETURN / DAMAGE_WRITEOFF /
  …), `+received / -removed` per row.

UI: `src/features/inventory/BatchHistoryPage.tsx` — filterable table, click-through timeline
modal, PDF/Excel export via the shared `exportRegister`.

## 16.5 / 16.6 — Tests (`runM16Demos` + `runM16E2E`)

`electron/services/selftest.ts` (run with `npm run selftest`), proven against the real DB:
- **Channel gate** — worker allowed for the right channels, blocked from the rest; admin
  allowed everywhere; no-session limited to public channels.
- **Service rejection** — a signed-in **worker** is rejected (`FORBIDDEN`) by cancel, restore,
  expenses, cash, settings, user-create, GST report, product-create, purchase-create; and a
  worker **can** create a delivery (allowed).
- **User management** — duplicate username rejected; disabled account cannot sign in; reset
  password works; **last active admin cannot be disabled/demoted** (restored in `finally`).
- **Import** — a file with an error + a duplicate is blocked and imports nothing; a clean file
  imports all rows in one transaction.
- **Batch history** — a purchase creates a traceable batch (timeline shows PURCHASE + initial
  qty; history lists current qty), then is cleaned up.
- **Production validation E2E** (`runM16E2E`) — product → purchase → sale (FEFO) → expense →
  cash day → delivery → complaint → missed sale → backup → reconcile (stock = batch sum,
  never negative), then full cleanup.

The core flow now signs in a throwaway admin (invoice cancel is admin-gated), and the M8
restore round-trip re-authenticates before the admin-gated restore.

---

## File map (M16)

```
prisma/schema.prisma                                  User.role default WORKER + isActive + lastLoginAt
prisma/migrations/20260609140000_m16_rbac_user_mgmt/  (new) ALTER TABLE User
shared/enums.ts                                       USER_ROLES = [ADMIN, WORKER]
shared/permissions.ts                                 (new) channel + route allow-lists, isChannelAllowed/isRouteAllowed
shared/dto.ts                                         UserDTO (+isActive/lastLoginAt/createdAt); User{Create,Update}Input, ResetPasswordInput; Import* ; BatchHistory*/BatchTimeline/BatchMovement
shared/ipc.ts                                         user:* , import:* , batch:history|timeline channels
electron/services/authService.ts                     getCurrentUser, requireAdmin; login stamps lastLoginAt + rejects disabled
electron/services/permissions? (in shared)           gate consumed by registry
electron/ipc/registry.ts                             RBAC gate before dispatch
electron/services/validation.ts                      userCreate/userUpdate/resetPassword schemas
electron/services/userService.ts                     (new) list/create/update/resetPassword (+lockout protection)
electron/services/importService.ts                   (new) CSV parser + template/pickFile/parse/commit
electron/services/batchHistoryService.ts             (new) history/timeline
electron/services/{sale,purchase,product,supplier,customer,expense,cashRegister,goodsReturn,damage,fridge,report,settings,backup}Service.ts   requireAdmin guards
electron/ipc/handlers.ts                              user:* , import:* , batch:* registrations
electron/repositories/mappers.ts                     toUserDTO (+isActive/lastLoginAt/createdAt)
src/components/AppShell.tsx                           role-filtered sidebar + new nav items
src/components/Icon.tsx                               users / import / history icons
src/App.tsx                                           AdminGuard + new routes (users/import/batches/history)
src/features/users/{UsersPage,UserModal}.tsx         (new)
src/features/import/ImportPage.tsx                    (new)
src/features/inventory/BatchHistoryPage.tsx          (new)
src/features/invoices/InvoicesPage.tsx               cancel hidden for workers
electron/services/selftest.ts                        runM16Demos + runM16E2E; root-session login; M8 restore re-auth
```

---

## Release notes — v1.0.0 (production-ready)

**New in Milestone 16**
- **Roles & permissions:** Administrator vs Worker, enforced in UI + IPC + services.
- **User management:** create/edit/disable users, reset passwords, change roles, force
  password change; last-admin lockout protection; users are never deleted.
- **Data import:** bulk-load products/customers/suppliers from CSV — template download,
  live preview with error & duplicate detection, all-or-nothing transactional import.
- **Batch history:** trace every batch's initial vs current quantity and full movement
  timeline, with filters and export.
- **Hardened login:** disabled accounts blocked; last-login tracking.
- **Tests:** self-test grown from 78 → **131 checks**, including RBAC, import, batch history,
  and an end-to-end production-validation scenario.

Carried from V1 + Phase 2: offline GST-compliant billing, FEFO stock with batch/expiry,
append-only audit log, statutory registers (Schedule H1, expiry/return + credit note, fridge
temperature, damage), expenses + daily cash register, home delivery / complaints / missed
sales, reports hub + GST summary (captured, not filed), backup/restore with attachments.

**Acceptance:** typecheck clean · build clean · NSIS packaged · self-test 131/131 ·
backup/restore round-trip · import all-or-nothing · permission tests pass.

---

## Remaining V2 backlog (NOT built — data hooks only where noted)

- GST **e-filing / IRP e-invoicing** (IRN/QR fields already nullable on Invoice).
- Barcode scanner, thermal-printer integration.
- Multi-branch, cloud backup/sync, mobile app, WhatsApp sharing.
- Purchase orders, credit collection workflows.
- Granular/custom roles beyond Admin/Worker; per-user activity dashboard.
- Native **.xlsx** import/export (today: CSV, which Excel reads/writes natively).
- Update existing records on import (today: import only creates new records).
