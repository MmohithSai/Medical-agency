import { describe, it, expect } from 'vitest'
import { classifyRestoreEntry, planRestore } from '../electron/lib/restoreValidation'

// C3: the restore boundary must reject path traversal, absolute paths, and any entry that
// is not the DB file, the DB WAL sidecar, or a known attachment.
describe('classifyRestoreEntry — allowlist', () => {
  it('accepts the database file', () => {
    expect(classifyRestoreEntry('medagency.db').kind).toBe('db')
  })

  it('accepts the WAL sidecar', () => {
    expect(classifyRestoreEntry('medagency.db-wal').kind).toBe('db-wal')
  })

  it('accepts attachments in a known category with an allowed extension', () => {
    expect(classifyRestoreEntry('attachments/prescriptions/abc.pdf').kind).toBe('attachment')
    expect(classifyRestoreEntry('attachments/damage/IMG.JPG'.toLowerCase()).kind).toBe('attachment')
    expect(classifyRestoreEntry('attachments/delivery/proof.png').kind).toBe('attachment')
    expect(classifyRestoreEntry('attachments/misc/x.webp').kind).toBe('attachment')
  })

  it('rejects parent-directory traversal', () => {
    expect(classifyRestoreEntry('../evil.db').kind).toBe('rejected')
    expect(classifyRestoreEntry('attachments/../../evil.png').kind).toBe('rejected')
  })

  it('rejects absolute paths and drive prefixes', () => {
    expect(classifyRestoreEntry('/etc/passwd').kind).toBe('rejected')
    expect(classifyRestoreEntry('C:/Windows/system32/x.dll').kind).toBe('rejected')
  })

  it('rejects backslash separators', () => {
    expect(classifyRestoreEntry('attachments\\damage\\x.png').kind).toBe('rejected')
  })

  it('rejects unknown attachment categories and extensions', () => {
    expect(classifyRestoreEntry('attachments/secrets/x.png').kind).toBe('rejected')
    expect(classifyRestoreEntry('attachments/misc/x.exe').kind).toBe('rejected')
  })

  it('rejects unexpected attachment depth', () => {
    expect(classifyRestoreEntry('attachments/misc/sub/x.png').kind).toBe('rejected')
    expect(classifyRestoreEntry('attachments/misc').kind).toBe('rejected')
  })

  it('rejects unknown top-level entries', () => {
    expect(classifyRestoreEntry('manifest.json').kind).toBe('rejected')
    expect(classifyRestoreEntry('other.db').kind).toBe('rejected')
  })
})

describe('planRestore — whole-ZIP validation', () => {
  it('accepts a valid DB-only backup', () => {
    const plan = planRestore(['medagency.db'])
    expect(plan.ok).toBe(true)
    expect(plan.dbEntry).toBe('medagency.db')
    expect(plan.attachmentEntries).toEqual([])
  })

  it('accepts DB + WAL + attachments', () => {
    const plan = planRestore([
      'medagency.db',
      'medagency.db-wal',
      'attachments/prescriptions/a.pdf',
      'attachments/damage/b.png'
    ])
    expect(plan.ok).toBe(true)
    expect(plan.walEntry).toBe('medagency.db-wal')
    expect(plan.attachmentEntries).toHaveLength(2)
  })

  it('rejects a ZIP with no database', () => {
    const plan = planRestore(['attachments/misc/a.png'])
    expect(plan.ok).toBe(false)
    expect(plan.errors.join(' ')).toMatch(/missing database/i)
  })

  it('rejects duplicate database entries', () => {
    // Two different names can't both be the db, but a crafted ZIP could list the same name twice.
    const plan = planRestore(['medagency.db', 'medagency.db'])
    expect(plan.ok).toBe(false)
    expect(plan.errors.join(' ')).toMatch(/duplicate database/i)
  })

  it('rejects the whole ZIP if any entry is untrusted', () => {
    const plan = planRestore(['medagency.db', '../evil.sh'])
    expect(plan.ok).toBe(false)
  })
})
