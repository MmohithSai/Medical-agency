// C3: strict allowlist for entries inside a restore ZIP. The restore boundary must NOT trust
// the ZIP library to defend against path traversal or unexpected files — every entry is
// classified here and anything not explicitly recognised is rejected before extraction.
//
// Pure (string-only) so it can be unit-tested without Electron or a real ZIP.

export type RestoreEntryKind = 'db' | 'db-wal' | 'attachment'

export interface RestoreEntryClassification {
  kind: RestoreEntryKind | 'rejected'
  /** Why an entry was rejected (for diagnostics); undefined when accepted. */
  reason?: string
}

// Mirror of attachmentService's allowlist — kept in sync intentionally.
const ATTACHMENT_CATEGORIES = new Set(['prescriptions', 'damage', 'delivery', 'misc'])
const ATTACHMENT_EXT = new Set([
  '.pdf', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.tif', '.tiff'
])

/** Default DB base name (matches db/paths.ts getDbPath()). */
export const DEFAULT_DB_NAME = 'medagency.db'

function isUnsafePath(name: string): boolean {
  if (!name) return true
  if (name.includes('\0')) return true // null byte
  if (name.includes('\\')) return true // backslash (Windows traversal / separator)
  if (name.startsWith('/')) return true // absolute (posix)
  if (/^[a-zA-Z]:/.test(name)) return true // drive-letter prefix (e.g. C:)
  // any ".." path segment
  if (name.split('/').some((seg) => seg === '..')) return true
  return false
}

function lowerExt(file: string): string {
  const dot = file.lastIndexOf('.')
  return dot < 0 ? '' : file.slice(dot).toLowerCase()
}

/**
 * Classify a single ZIP entry name against the strict allowlist.
 * Accepts only: the DB file, an optional DB WAL sidecar, and
 * `attachments/<known-category>/<safe-file-with-allowed-ext>`.
 */
export function classifyRestoreEntry(
  entryName: string,
  dbName: string = DEFAULT_DB_NAME
): RestoreEntryClassification {
  if (isUnsafePath(entryName)) {
    return { kind: 'rejected', reason: `unsafe path: ${entryName}` }
  }
  if (entryName === dbName) return { kind: 'db' }
  if (entryName === `${dbName}-wal`) return { kind: 'db-wal' }

  if (entryName.startsWith('attachments/')) {
    const parts = entryName.split('/')
    // Exactly attachments/<category>/<file>
    if (parts.length !== 3) {
      return { kind: 'rejected', reason: `unexpected attachment depth: ${entryName}` }
    }
    const [, category, file] = parts
    if (!ATTACHMENT_CATEGORIES.has(category)) {
      return { kind: 'rejected', reason: `unknown attachment category: ${category}` }
    }
    if (!file || !ATTACHMENT_EXT.has(lowerExt(file))) {
      return { kind: 'rejected', reason: `disallowed attachment file: ${file}` }
    }
    return { kind: 'attachment' }
  }

  return { kind: 'rejected', reason: `unexpected top-level entry: ${entryName}` }
}

export interface RestorePlan {
  ok: boolean
  errors: string[]
  dbEntry: string | null
  walEntry: string | null
  attachmentEntries: string[]
}

/**
 * Validate the full set of (file) entry names in a restore ZIP. Returns a plan describing
 * what will be extracted, or the set of reasons the ZIP must be rejected. The ZIP is rejected
 * unless it contains exactly one DB entry and every entry is on the allowlist.
 */
export function planRestore(entryNames: string[], dbName: string = DEFAULT_DB_NAME): RestorePlan {
  const errors: string[] = []
  let dbEntry: string | null = null
  let walEntry: string | null = null
  const attachmentEntries: string[] = []

  for (const name of entryNames) {
    const c = classifyRestoreEntry(name, dbName)
    switch (c.kind) {
      case 'db':
        if (dbEntry) errors.push(`duplicate database entry: ${name}`)
        else dbEntry = name
        break
      case 'db-wal':
        if (walEntry) errors.push(`duplicate WAL entry: ${name}`)
        else walEntry = name
        break
      case 'attachment':
        attachmentEntries.push(name)
        break
      case 'rejected':
        errors.push(c.reason ?? `rejected entry: ${name}`)
        break
    }
  }

  if (!dbEntry) errors.push(`missing database file (${dbName})`)

  return { ok: errors.length === 0, errors, dbEntry, walEntry, attachmentEntries }
}
