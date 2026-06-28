# Seed Data — Demo / Client-Evaluation Build

This app can ship with a fully populated sample catalogue so the client can exercise **every
feature** without manually entering data first. This document explains what gets seeded, how to
produce a seeded installer, and how each piece of seed data maps to a feature you can test.

> Source of truth: `electron/services/devSeed.ts` (`seedIfEmpty()`).

---

## 1. How to build a seeded installer for the client

```bash
npm run build:demo
```

This sets `MEDAGENCY_DEMO_SEED=1`, which `electron.vite.config.ts` bakes into the main bundle as
the `__DEMO_SEED__` constant. The resulting installer (`release/Medical Agency-Setup-1.0.0.exe`)
will **seed sample data on its first launch** (only when the database is empty).

A normal production build stays **empty** — nothing changes for go-live:

```bash
npm run build       # __DEMO_SEED__ = false → no seeding in the packaged app
```

In **dev** (`npm run dev`) the seed always runs against an empty database, as before.

### Gating rules (why your real go-live build is safe)

| Build command       | `app.isPackaged` | `__DEMO_SEED__` | Seeds on first launch? |
| ------------------- | ---------------- | --------------- | ---------------------- |
| `npm run dev`       | false            | false           | ✅ yes (dev convenience) |
| `npm run build`     | true             | false           | ❌ no (clean go-live)   |
| `npm run build:demo`| true             | **true**        | ✅ yes (client testing) |

Seeding is **idempotent** and only fills an **empty** catalogue — it never duplicates or
overwrites existing data. If the client has already started entering real data, re-launching
won't touch it.

---

## 2. Login credentials (seeded)

| Role   | Username | Password   | Notes |
| ------ | -------- | ---------- | ----- |
| Admin  | `admin`  | `admin123` | Bootstrapped on every launch (prod + dev). Prompts for a password change on first login. |
| Worker | `worker` | `worker123`| Seeded for RBAC testing. Logs in directly (no forced change) — **demo convenience only**. |

Use the two accounts to compare **Admin** (full access) vs **Worker** (sales + day-to-day
operations only) — see `USER_ROLES.md`.

> For a real deployment, change/disable these via **Users** (`/users`) before handing over.

---

## 3. What gets seeded

| Data            | Count | Notes |
| --------------- | ----- | ----- |
| Agency settings | 1     | "Sunrise Pharma Distributors", GSTIN + drug licence, Maharashtra (state 27), invoice prefix `INV-2026-`. |
| Suppliers       | 13    | Real-world Indian pharma names, fully filled (contact, phone, email, GSTIN, address). |
| Customers       | 8     | Mix of **Pharmacy / Hospital / Clinic / Individual** across states 24/27/29/36 — covers **intra- and inter-state GST** (CGST+SGST vs IGST). Includes a "Walk-in Customer". |
| Products        | 106   | Realistic SKUs across ~20 categories, **every field populated** (generic, brand, HSN, GST 5/12/18%, unit, purchase/selling/MRP, min-stock, schedule + cold-chain flags). |
| Batches         | 106   | One opening batch per product (`B-<code>-01`) with manufacturing + expiry dates and quantity. |

### Deliberate variety (so every report/register has something to show)

| Scenario                 | Roughly | Why it's there |
| ------------------------ | ------- | -------------- |
| **Expired** batches      | 2       | Test the **Expiry / Goods-Return** register and credit notes. (FEFO sales never dispense expired stock.) |
| **Near-expiry** (≤30 days)| 5      | Test expiry **alerts** and proactive returns. |
| **Below minimum** stock  | ~4      | Test the **low-stock** indicator / reorder report (e.g. Naproxen, Voglibose, Theophylline, Glimepiride). |
| **Cold-chain** products  | 7       | Insulins + vaccines flagged `requiresColdChain` (2–8 °C) for the **Refrigerator temperature log** and excursion handling. |
| **Schedule H1** drugs    | 16      | Trigger the **Schedule H1 register** at billing (antibiotics, codeine syrup, alprazolam, etc.). |
| **Schedule X** drugs     | 4       | Alprazolam, Clonazepam, Diazepam, Codeine syrup. |
| **Schedule H** drugs     | many    | Most prescription-only medicines flagged. |

---

## 4. Feature → seed-data map (what to test with what)

| Feature / module                  | What the seed gives you to test it |
| --------------------------------- | ---------------------------------- |
| **Inventory & catalogue**         | 106 products with stock, categories, prices, schedule + cold-chain flags. |
| **Batch & expiry tracking**       | One batch per product with varied expiry; expired + near-expiry batches present. |
| **Batch history** (Admin)         | Each product has an initial batch + purchase movements once you record purchases. |
| **Billing / GST invoice**         | Customers in different states → CGST+SGST vs IGST; per-line GST at 5/12/18%; HSN, batch, expiry, MRP per line. |
| **Schedule H1 register**          | Bill an H1 drug (e.g. `Azithromycin 500`, `Corex`, `Alprax 0.5`) → H1 entry prompt. |
| **Purchases**                     | 13 suppliers ready to receive goods against. |
| **Expiry / Goods-Return**         | Expired/near-expiry batches to return + raise credit notes. |
| **Refrigerator temp log**         | 7 cold-chain products (insulin, vaccines) tied to fridge storage. |
| **Damage register**              | Any product/batch can be written off (DAMAGE_WRITEOFF). |
| **Expenses / Daily cash register**| Record cash sales + cash expenses; close/reopen a day. |
| **Home delivery / Complaints / Missed sales** | Customers + products available to log against. |
| **Reports hub** (sales/purchases/inventory/GST) | Populated once you run a few sales/purchases. |
| **CSV import** (Admin)            | Catalogue already has rows → exercise duplicate detection on import. |
| **RBAC (Admin vs Worker)**        | Log in as `worker` vs `admin` and compare available actions. |
| **Backups**                       | Take a manual backup; the auto-daily backup also runs on launch. |

> Reports and registers that aggregate **transactions** (sales, purchases, register entries) will
> start empty by design — the seed provides **master data**; record a few sales/purchases to see
> them populate. (This was the chosen scope: catalogue + masters, not pre-filled transactions.)

---

## 5. Resetting / re-seeding

The live database is at:

```
%APPDATA%\Medical Agency\medagency.db
```

To start over from a clean seeded state, **close the app**, delete that file (and the
`backups\` / `attachments\` folders if you want a full reset), then relaunch the demo build —
`seedIfEmpty()` repopulates the empty database.

---

## 6. Editing the seed

All sample data lives in `electron/services/devSeed.ts`:

- `PRODUCTS` — the catalogue array (add/adjust SKUs here; keep `code` unique).
- `SUPPLIERS`, `CUSTOMERS` — master lists.
- `DEMO_WORKER` — the seeded worker credentials.

After editing, run `npm run typecheck` and `npm run selftest` (the self-test depends on the
seeded `PARA500` product and `Walk-in Customer`), then `npm run build:demo`.
