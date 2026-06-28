import { describe, it, expect } from 'vitest'
import {
  assertImportFileSize,
  assertImportRowCount,
  ImportLimitError,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS
} from '../electron/lib/importLimits'

// M3: CSV imports are bounded so a huge/malformed file can't freeze the app.
describe('import limits', () => {
  it('accepts a file at or under the byte cap', () => {
    expect(() => assertImportFileSize(0)).not.toThrow()
    expect(() => assertImportFileSize(MAX_IMPORT_BYTES)).not.toThrow()
  })

  it('rejects a file over the byte cap with a clear error', () => {
    expect(() => assertImportFileSize(MAX_IMPORT_BYTES + 1)).toThrow(ImportLimitError)
    try {
      assertImportFileSize(MAX_IMPORT_BYTES + 1)
    } catch (e) {
      expect((e as Error).message).toMatch(/too large/i)
    }
  })

  it('accepts a row count at or under the row cap', () => {
    expect(() => assertImportRowCount(0)).not.toThrow()
    expect(() => assertImportRowCount(MAX_IMPORT_ROWS)).not.toThrow()
  })

  it('rejects a row count over the cap', () => {
    expect(() => assertImportRowCount(MAX_IMPORT_ROWS + 1)).toThrow(ImportLimitError)
  })
})
