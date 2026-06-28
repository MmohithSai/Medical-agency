import AdmZip from 'adm-zip'
import Database from 'better-sqlite3'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, statSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { getDbPath, getBackupsDir, getAttachmentsDir } from '../db/paths'
import { getPrisma, disconnectPrisma } from '../db/client'
import { reconcileStock } from './stockCore'
import { ensureSettings } from './settingsService'
import { requireAdmin, getCurrentUser } from './authService'
import { securityEventService } from './securityEventService'
import { planRestore } from '../lib/restoreValidation'
import { AppError, NotFoundError } from '../lib/errors'

// Back up the main DB and the WAL log. The -shm shared-memory file is memory-mapped (and locked
// on Windows) and is auto-rebuilt by SQLite from the db/-wal, so we never zip or restore it.
const DB_SIDECARS = ['', '-wal']
const ATTACHMENTS_PREFIX = 'attachments' // folder name inside the backup zip

function timestamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

async function checkpoint(): Promise<void> {
  try {
    await getPrisma().$executeRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE);')
  } catch {
    /* best-effort; WAL files are also included in the zip */
  }
}

async function pruneOld(): Promise<void> {
  const settings = await ensureSettings()
  const keep = Math.max(1, settings.backupKeepCount)
  const files = listBackupFiles()
  for (const f of files.slice(keep)) {
    try {
      unlinkSync(f.path)
    } catch {
      /* ignore */
    }
  }
}

/**
 * C2: validate a staged backup DB before it is allowed to replace the live database.
 * Runs SQLite `integrity_check` and confirms the file is actually a Medical Agency DB
 * (has the `_migrations` tracking table). Throws on any problem.
 */
function assertStagedDbHealthy(dbFile: string): void {
  const db = new Database(dbFile, { readonly: true, fileMustExist: true })
  try {
    const res = db.pragma('integrity_check') as { integrity_check: string }[]
    const ok = Array.isArray(res) && res.length === 1 && res[0]?.integrity_check === 'ok'
    if (!ok) {
      throw new AppError('Restore aborted: backup database failed integrity_check', 'RESTORE_CORRUPT')
    }
    const tracking = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='_migrations'")
      .get()
    if (!tracking) {
      throw new AppError('Restore aborted: file is not a Medical Agency database', 'RESTORE_WRONG_DB')
    }
  } finally {
    db.close()
  }
}

function listBackupFiles(): { path: string; createdAt: string; sizeBytes: number }[] {
  const dir = getBackupsDir()
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => f.endsWith('.zip'))
    .map((f) => {
      const p = join(dir, f)
      const st = statSync(p)
      return { path: p, createdAt: st.mtime.toISOString(), sizeBytes: st.size }
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export const backupService = {
  async create(): Promise<{ path: string }> {
    await checkpoint()
    const dir = getBackupsDir()
    mkdirSync(dir, { recursive: true })
    const dbPath = getDbPath()
    const zip = new AdmZip()
    for (const suffix of DB_SIDECARS) {
      const file = dbPath + suffix
      if (existsSync(file)) zip.addLocalFile(file)
    }
    // Include the offline attachments folder (prescription scans, damage photos, delivery proof).
    const attachmentsDir = getAttachmentsDir()
    if (existsSync(attachmentsDir)) {
      zip.addLocalFolder(attachmentsDir, ATTACHMENTS_PREFIX)
    }
    const out = join(dir, `backup-${timestamp()}.zip`)
    zip.writeZip(out)
    await pruneOld()
    const actor = getCurrentUser()
    await securityEventService.record({
      action: 'BACKUP_CREATED',
      userId: actor?.id ?? null,
      username: actor?.username ?? '',
      detail: basename(out)
    })
    return { path: out }
  },

  list(): { path: string; createdAt: string; sizeBytes: number }[] {
    return listBackupFiles()
  },

  /**
   * Restore from a backup ZIP. Hardened (C2/C3):
   *  1. Validate every ZIP entry against a strict allowlist (reject traversal / unknown files).
   *  2. Extract into a disposable staging dir — never the live dir yet.
   *  3. Run SQLite integrity_check + a "is this our DB" sanity check on the staged DB.
   *  4. Take a pre-restore backup of the current live state (recoverable artifact).
   *  5. Atomically swap live ↔ staged, moving the old state aside; roll back on any failure.
   *  6. Reconnect and reconcile.
   * The app should be restarted after a successful restore.
   */
  async restore(zipPath: string): Promise<true> {
    requireAdmin() // restoring overwrites the live DB — admin only
    if (!existsSync(zipPath)) throw new NotFoundError('Backup file not found')
    const dbPath = getDbPath()
    const dbName = basename(dbPath)
    const attachmentsDir = getAttachmentsDir()

    // 1) C3: validate every entry against the strict allowlist BEFORE touching anything.
    const zip = new AdmZip(zipPath)
    const fileEntries = zip.getEntries().filter((e) => !e.isDirectory)
    const plan = planRestore(fileEntries.map((e) => e.entryName), dbName)
    if (!plan.ok || !plan.dbEntry) {
      throw new AppError(`Invalid or untrusted backup: ${plan.errors.join('; ')}`, 'RESTORE_INVALID')
    }

    // 2) Extract allowed entries into a disposable staging dir.
    const staging = mkdtempSync(join(tmpdir(), 'medagency-restore-'))
    try {
      zip.extractEntryTo(plan.dbEntry, staging, false, true) // db -> staging/<dbName>
      if (plan.walEntry) zip.extractEntryTo(plan.walEntry, staging, false, true)
      for (const a of plan.attachmentEntries) zip.extractEntryTo(a, staging, true, true) // keep attachments/<cat>/<file>

      const stagedDb = join(staging, dbName)
      if (!existsSync(stagedDb)) {
        throw new AppError('Restore failed: database missing after extraction', 'RESTORE_INCOMPLETE')
      }

      // 3) C2: prove the staged DB is healthy and really ours before it goes live.
      assertStagedDbHealthy(stagedDb)

      // 4) Pre-restore safety backup of the CURRENT live state (best-effort, recoverable).
      try {
        await this.create()
      } catch (e) {
        console.warn('[backup] pre-restore backup failed (continuing):', e)
      }

      // 5) Release the live DB handle, then atomically swap with rollback on any failure.
      await disconnectPrisma()
      const rollback = mkdtempSync(join(tmpdir(), 'medagency-rollback-'))
      const ops: { live: string; saved: string }[] = []
      const moveAside = (live: string): void => {
        if (existsSync(live)) {
          const saved = join(rollback, basename(live))
          renameSync(live, saved)
          ops.push({ live, saved })
        }
      }
      try {
        // Move the current DB + WAL/SHM sidecars aside so SQLite rebuilds from the restored set.
        for (const suffix of ['', '-wal', '-shm']) moveAside(dbPath + suffix)
        renameSync(stagedDb, dbPath)
        const stagedWal = join(staging, `${dbName}-wal`)
        if (existsSync(stagedWal)) renameSync(stagedWal, dbPath + '-wal')

        // Only replace attachments when the backup actually carried them, so a DB-only
        // backup never wipes the live attachment store.
        if (plan.attachmentEntries.length > 0) {
          moveAside(attachmentsDir)
          const stagedAttachments = join(staging, ATTACHMENTS_PREFIX)
          if (existsSync(stagedAttachments)) renameSync(stagedAttachments, attachmentsDir)
        }
      } catch (swapErr) {
        // Roll back to the exact pre-swap live state.
        try {
          for (const op of ops) {
            if (existsSync(op.live)) rmSync(op.live, { recursive: true, force: true })
            if (existsSync(op.saved)) renameSync(op.saved, op.live)
          }
        } catch (rbErr) {
          console.error('[backup] rollback failed:', rbErr)
        }
        getPrisma()
        throw new AppError(
          `Restore failed and was rolled back: ${swapErr instanceof Error ? swapErr.message : String(swapErr)}`,
          'RESTORE_FAILED'
        )
      } finally {
        try {
          rmSync(rollback, { recursive: true, force: true })
        } catch {
          /* best effort — temp dir */
        }
      }

      // 6) Reconnect to the restored DB and self-heal any drift.
      getPrisma()
      await reconcileStock()
      // Record into the restored DB so the new state documents that a restore happened.
      const actor = getCurrentUser()
      await securityEventService.record({
        action: 'BACKUP_RESTORED',
        userId: actor?.id ?? null,
        username: actor?.username ?? '',
        detail: basename(zipPath)
      })
      return true
    } finally {
      try {
        rmSync(staging, { recursive: true, force: true })
      } catch {
        /* best effort — temp dir */
      }
    }
  },

  /** Create one backup per day on launch (skip if today already has one). */
  async autoDaily(): Promise<void> {
    const files = listBackupFiles()
    const today = timestamp().slice(0, 8)
    const hasToday = files.some((f) => basename(f.path).includes(`backup-${today}`))
    if (!hasToday) {
      try {
        await this.create()
        console.log('[backup] automatic daily backup created')
      } catch (e) {
        console.warn('[backup] auto daily backup failed:', e)
      }
    }
  }
}
