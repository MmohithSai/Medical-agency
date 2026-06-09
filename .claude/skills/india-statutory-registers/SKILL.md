---
name: india-statutory-registers
description: Use whenever building or changing the Schedule H1 register, expiry/return + credit note, refrigerator temperature log, or any drug-inspector-facing record.
---

# India statutory & inspector-facing registers

Production rules for the Phase 2 registers (see `TASKS.md` Phase 2, milestones 9–14). These records
must survive a drug-inspector audit and a GST review.

## Cross-cutting (all statutory registers)
- **Append-only & retention-aware.** Never UPDATE or DELETE a statutory row. A correction is a NEW
  row that references the original via `correctsEntryId`. Enforce **≥3-year retention** — never
  auto-purge inside that window; surface a "retained since" date. Treat like the audit log.
- **Attribution.** Every entry stores `createdBy` (userId from `authService.requireUserId()`) and
  `createdAt`. Do not allow a register write while signed out.
- **Offline attachments** go through `attachmentService` → `userData/attachments/<category>/<uuid.ext>`
  (never base64-in-DB, never network). The backup ZIP includes that folder.
- **Export.** Date-range PDF + Excel/CSV via the shared `registerExportService` (`register:export`)
  / renderer `exportRegister` helper. Don't build per-module exporters. H1 export mirrors the
  customary **Annexure-IV** column layout.
- **Money** stays `Float` rupees + `round2()` (Decision P2-1). **GST is captured, not filed.**

## Schedule H1 register (M9) — statutory, highest priority
Basis: Drugs & Cosmetics Rules, Schedule H1 (GSR 588(E)) — separate register at the **time of supply**,
retained 3 years, open to inspection.
- `Product.isScheduleH1` drives detection: if any sale line is an H1 product, billing **requires** an
  H1 capture step **before** the sale can be saved (block with a clear message if missing).
- Mandatory captured fields: **prescriber** name + address + registration no. + contact;
  **patient** name + address + phone; **drug** name (snapshot) + quantity + **supply date**
  (= invoice date); optional **prescription scan** (→ attachments).
- Create `H1RegisterEntry` rows linked to the invoice/line **in the same transaction** as the sale.
- Cancelling an invoice with H1 lines: **keep** the H1 entries (statutory) and record a correction
  linking them to the cancellation — never delete.

## Expiry / goods-return register + credit note (M10)
Basis: CBIC Circular **72/46/2018-GST** — returns handled via credit note OR fresh-supply invoice;
**reverse ITC** if it was availed.
- Action a batch: **Return-to-supplier / Destroy / Write-off**, qty ≤ batch qty. Deduct stock via the
  `EXPIRY_RETURN` audit action (see `inventory-invariants`), append-only `GoodsReturn` row, one txn.
- Capture credit note: supplier, ref + date + amount, computed/entered **ITC-reversal amount**
  (informational in V1), status awaiting/received. Report expired value / recovered / net loss.

## Refrigerator temperature log (M11)
Norm: **2–8 °C** refrigerated (configurable per `FridgeUnit`). Record current + min + max **twice
daily (AM/PM)**. Auto-flag `withinRange`; when out of range, **require** an `excursionAction` note and
offer a quick path to a `TEMP_EXCURSION` damage write-off. Dashboard badge when today's AM or PM
reading is missing. Append-only; date-range export.

## Damage register (M12)
Record batch + qty + reason (broken/strip/temp/other) + notes + optional photo. Deduct via
`DAMAGE_WRITEOFF` (one txn, never negative, keep zero-qty batch). Shrinkage-value report.
