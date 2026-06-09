import AdmZip from 'adm-zip'
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { getDbPath, getBackupsDir, getAttachmentsDir } from '../db/paths'
import { getPrisma, disconnectPrisma } from '../db/client'
import { reconcileStock } from './stockCore'
import { ensureSettings } from './settingsService'
import { requireAdmin } from './authService'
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
    return { path: out }
  },

  list(): { path: string; createdAt: string; sizeBytes: number }[] {
    return listBackupFiles()
  },

  async restore(zipPath: string): Promise<true> {
    requireAdmin() // restoring overwrites the live DB — admin only
    if (!existsSync(zipPath)) throw new NotFoundError('Backup file not found')
    const dbPath = getDbPath()
    const dir = dirname(dbPath)

    // Release the DB handle before overwriting the files.
    await disconnectPrisma()

    // Remove current WAL sidecars so SQLite rebuilds cleanly from the restored set.
    for (const suffix of ['-wal', '-shm']) {
      const f = dbPath + suffix
      if (existsSync(f)) {
        try {
          unlinkSync(f)
        } catch {
          /* ignore */
        }
      }
    }

    const zip = new AdmZip(zipPath)
    let attachmentEntries = 0
    for (const entry of zip.getEntries()) {
      if (entry.isDirectory) continue
      if (entry.entryName.startsWith(ATTACHMENTS_PREFIX + '/')) {
        // Preserve the attachments/<category>/<file> path under userData.
        zip.extractEntryTo(entry.entryName, dir, true, true)
        attachmentEntries++
      } else {
        // DB files (and WAL sidecars) restore flat to the userData dir by base name.
        zip.extractEntryTo(entry.entryName, dir, false, true)
      }
    }

    // Validate the attachments folder materialised when the backup contained attachments.
    if (attachmentEntries > 0 && !existsSync(getAttachmentsDir())) {
      throw new AppError('Restore failed: attachments folder was not recreated', 'RESTORE_INCOMPLETE')
    }

    // Reconnect and self-heal any drift.
    getPrisma()
    await reconcileStock()
    return true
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
