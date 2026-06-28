/**
 * M3: bound CSV imports so a huge or malformed file can't freeze the app (it is read fully into
 * memory and parsed into a matrix + preview). Caps are generous for a single agency's catalogue
 * but firmly finite. Pure + throwing so both the file picker and the parser can guard, and so the
 * thresholds are unit-testable.
 */
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024 // 5 MB
export const MAX_IMPORT_ROWS = 10_000 // data rows (excluding the header)

export class ImportLimitError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ImportLimitError'
  }
}

export function assertImportFileSize(byteLength: number): void {
  if (byteLength > MAX_IMPORT_BYTES) {
    const mb = (byteLength / (1024 * 1024)).toFixed(1)
    throw new ImportLimitError(
      `Import file is too large (${mb} MB). The limit is ${MAX_IMPORT_BYTES / (1024 * 1024)} MB. Split the file and import in batches.`
    )
  }
}

export function assertImportRowCount(dataRowCount: number): void {
  if (dataRowCount > MAX_IMPORT_ROWS) {
    throw new ImportLimitError(
      `Import has too many rows (${dataRowCount}). The limit is ${MAX_IMPORT_ROWS}. Split the file and import in batches.`
    )
  }
}
