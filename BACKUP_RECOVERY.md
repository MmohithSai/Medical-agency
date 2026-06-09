# Backup & Recovery

The app keeps your data safe **offline**. Backups are self-contained ZIP files that include
the database **and** all attachments (prescription scans, damage photos, delivery proofs).

Screen: **Backup** (administrators only).

---

## What a backup contains

A backup ZIP (`backups\backup-YYYYMMDD-HHMMSS.zip`) contains:

- `medagency.db` (and the `-wal` write-ahead log) — the full database: products, batches,
  stock, invoices, purchases, customers, suppliers, all statutory & financial registers,
  the append-only audit log, users, and settings.
- `attachments/<category>/...` — every uploaded file.

> The SQLite `-shm` shared-memory file is intentionally **not** included — it is rebuilt
> automatically from the DB/WAL on open.

## Automatic daily backup

- On launch the app creates **one backup per day** automatically (skipped if today already
  has one). Before backing up it checkpoints the WAL so the DB file is consistent.
- Old backups are pruned to the count set in **Settings → backups to keep** (default 14).
  Increase this if you have disk space and want a longer history.

## Manual backup (do this before risky actions)

**Backup → Backup now.** Always take a manual backup before:
- upgrading the app to a new version,
- restoring an older backup,
- any bulk change (large import, mass edits).

Copy backups off the machine periodically (USB / network drive) so a disk failure doesn't
take both the data and the backups.

## Restore

**Backup → Restore** → pick a backup ZIP.

What happens:
1. The live database connection is released.
2. The DB files and the attachments folder are replaced from the ZIP.
3. The app reconnects and runs `reconcileStock()` to self-heal any cache drift.

> **Restore replaces current data.** Always take a manual backup of the *current* state
> first, so you can roll forward again if you restored the wrong file. Restore is
> administrator-only.

## Where files live

Under `%APPDATA%\medical-agency\`:

| Folder | Contents |
|---|---|
| `backups\` | backup ZIPs (auto + manual) |
| `attachments\` | the live attachments (also copied into each backup) |
| `medagency.db` (+ `-wal`) | the live database |

## Data-integrity guarantees (why recovery is trustworthy)

- **Batches are the single source of truth for stock.** `currentStock` is a cache rebuilt by
  `reconcileStock()` (run on every launch and after every restore), so a restored DB always
  recomputes to consistent stock.
- **Every stock movement is one transaction** (all-or-nothing) and writes an **append-only
  audit row** — the audit log is never edited or deleted.
- **Invoices are never deleted** (cancellation marks them CANCELLED and restores the exact
  batch quantities). Statutory registers (H1, expiry/return, fridge, damage) are append-only.

## Disaster recovery checklist

1. Install the app on the replacement machine (see [DEPLOYMENT.md](DEPLOYMENT.md)).
2. Launch once so it initialises, then sign in as admin.
3. **Backup → Restore** the most recent good backup ZIP.
4. Verify: stock totals look right, the latest invoices are present, attachments open.
5. Confirm the automatic daily backup is running again.

## Routine recommendations

- Keep the automatic daily backup on; set "backups to keep" to at least 14–30.
- Copy the `backups\` folder to external media weekly.
- Test a restore on a spare machine occasionally — an untested backup is only a hope.
