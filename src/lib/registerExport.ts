import type { RegisterExportColumn, RegisterExportRequest } from '@shared/dto'
import { call } from './api'

/**
 * Renderer helper for the shared register/report exporter (M8.5).
 * A page describes its columns with a typed value accessor; this resolves the rows
 * to a serializable matrix and sends them to the main-process exporter.
 */
export interface ColumnDef<T> extends RegisterExportColumn {
  value: (row: T) => string | number
}

export async function exportRegister<T>(opts: {
  title: string
  subtitle?: string
  dateRange?: { from: string; to: string }
  meta?: { label: string; value: string }[]
  columns: ColumnDef<T>[]
  rows: T[]
  format: 'pdf' | 'csv'
  fileBaseName?: string
}): Promise<{ path: string }> {
  const req: RegisterExportRequest = {
    title: opts.title,
    subtitle: opts.subtitle,
    dateRange: opts.dateRange,
    meta: opts.meta,
    columns: opts.columns.map((c) => ({ header: c.header, align: c.align })),
    rows: opts.rows.map((r) => opts.columns.map((c) => c.value(r))),
    format: opts.format,
    fileBaseName: opts.fileBaseName
  }
  return call('register:export', req)
}
