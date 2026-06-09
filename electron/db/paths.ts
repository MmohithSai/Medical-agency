import { app } from 'electron'
import { join } from 'node:path'

/** Live database file — in the writable per-user dir, NEVER inside the asar/app bundle. */
export function getDbPath(): string {
  return join(app.getPath('userData'), 'medagency.db')
}

/** Directory holding shipped SQL migration files. */
export function getMigrationsDir(): string {
  if (app.isPackaged) {
    // Bundled via electron-builder extraResources -> resources/prisma/migrations
    return join(process.resourcesPath, 'prisma', 'migrations')
  }
  // Dev: electron-vite runs from the project root.
  return join(app.getAppPath(), 'prisma', 'migrations')
}

/** Directory for automatic + manual backups. */
export function getBackupsDir(): string {
  return join(app.getPath('userData'), 'backups')
}

/** Directory for offline file attachments (prescription scans, damage photos, delivery proof). */
export function getAttachmentsDir(): string {
  return join(app.getPath('userData'), 'attachments')
}
