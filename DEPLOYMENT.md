# Deployment Guide — Medical Agency

Offline Windows desktop app for an Indian pharmaceutical distribution agency
(inventory, GST billing, statutory registers, finances). Fully offline — **no internet
required at runtime**, no cloud, no telemetry.

This guide covers installing the packaged app on a client machine and first-run setup.
For roles see [USER_ROLES.md](USER_ROLES.md), for bulk data load see
[IMPORT_GUIDE.md](IMPORT_GUIDE.md), and for safety nets see
[BACKUP_RECOVERY.md](BACKUP_RECOVERY.md).

---

## 1. System requirements

- **Windows 10 / 11** (64-bit).
- ~300 MB free disk for the app + room for the database, backups, and attachments
  (prescription scans / damage photos / delivery proofs grow over time).
- No dev tools, no .NET, no database server — everything is bundled.

## 2. Build the installer (developer machine)

```bash
npm install          # installs deps; postinstall runs prisma generate + native rebuild
npm run typecheck    # strict TS, must be clean
npm run selftest     # in-Electron invariant + RBAC + import suite -> selftest-result.log
npm run build        # typecheck -> electron-vite build -> electron-builder (NSIS)
```

Output: **`release/Medical Agency-Setup-1.0.0.exe`** (NSIS installer).

The build is self-contained: better-sqlite3 ships as a prebuilt native module matched to
the pinned Electron version, Prisma runs in **rust-free** mode (no query-engine binary),
and the SQL migrations are bundled as `extraResources`.

## 3. Install on the client machine

1. Copy `Medical Agency-Setup-1.0.0.exe` to the machine (USB / local network).
2. Run it and follow the NSIS wizard. A Start-menu + desktop shortcut is created.
3. Launch **Medical Agency**.

On first launch the app:
- creates its database under the per-user data folder (see §5),
- applies all SQL migrations inside a transaction,
- bootstraps the **default admin** account,
- runs `reconcileStock()` and creates the first automatic daily backup.

## 4. First-run setup (do this in order)

1. **Sign in** with the default admin:
   - Username `admin`  ·  Password `admin123`
   - You are **forced to change the password** immediately. Do it and store it safely —
     there is no online password reset.
2. **Settings** → fill in agency name, **GSTIN**, **drug licence number(s)**, address,
   state code, invoice prefix & starting number. These print on every invoice/register and
   are legally required.
3. **Users** → create a login for each staff member. Give counter staff the **Worker**
   role; keep **Administrator** for the owner/manager (see [USER_ROLES.md](USER_ROLES.md)).
4. **Import Data** (optional) → bulk-load existing products / customers / suppliers from CSV
   (see [IMPORT_GUIDE.md](IMPORT_GUIDE.md)).
5. **Products / Purchases** → add or import the catalogue, then record opening stock via a
   purchase so batches & expiry are tracked from day one.
6. Confirm **Backup** settings (how many daily backups to keep) and note the backup folder.

## 5. Where data lives

Everything is under the Windows per-user data directory
`%APPDATA%\medical-agency\` (resolved from Electron's `userData`):

| Path | Contents |
|---|---|
| `medagency.db` (+ `-wal`) | the SQLite database (source of truth) |
| `attachments\<category>\` | prescription scans, damage photos, delivery proofs |
| `backups\` | automatic + manual backup ZIPs (DB + attachments) |
| `exports\` | generated PDF / CSV reports & registers |

**Back up the whole `medical-agency` folder** for a belt-and-suspenders copy, but the
in-app **Backup** ZIP already contains the DB *and* the attachments folder.

## 6. Upgrading to a newer version

1. Take a **manual backup** first (Backup → Backup now).
2. Run the new installer over the top (same install location). User data in `%APPDATA%`
   is **never** touched by install/uninstall.
3. On launch, any new migrations apply automatically inside a transaction. If a migration
   fails the app logs it and leaves the DB unchanged — restore the backup if needed.

## 7. Uninstalling

Use *Add or remove programs*. This removes the app binaries **only**. The `%APPDATA%\medical-agency`
data folder (database, backups, attachments) is left in place. Delete it manually if you
intend to wipe all data — make a backup copy first.

## 8. Operational checklist (acceptance)

Before handing over, confirm:

- [ ] Installer runs on a clean machine with no dev tools.
- [ ] First-run admin login + forced password change works.
- [ ] Settings (GSTIN, drug licence) saved and appear on a test invoice.
- [ ] A Worker login can bill but cannot see finance/settings/users (try it).
- [ ] A test sale deducts stock (FEFO) and prints a GST-compliant PDF.
- [ ] `Backup now` produces a ZIP; **Restore** brings data back (test on a copy).
- [ ] Automatic daily backup appears in the backups folder.

## 9. Troubleshooting

- **Locked out (forgot admin password):** there is no online reset. Restore a backup from
  before the change, or (last resort, on-site) an administrator can reset another admin's
  password from the **Users** screen — which is why you should keep **two** admin accounts.
- **"Insufficient stock" on a sale:** stock is the sum of non-expired batch quantities. Add
  a purchase or check expiry. Use **Settings → Recalculate stock** if a cache looks wrong.
- **App won't start after an OS change:** restore the latest backup into a fresh install.
