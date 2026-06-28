import { app, dialog } from 'electron'
import { readFileSync, writeFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type {
  ImportKind,
  ImportPreview,
  ImportRowPreview,
  ImportResult
} from '@shared/dto'
import { UNIT_TYPES, CUSTOMER_TYPES } from '@shared/enums'
import { getPrisma } from '../db/client'
import { requireAdmin } from './authService'
import { round2 } from '@shared/money'
import { ValidationError } from '../lib/errors'
import { assertImportFileSize, assertImportRowCount } from '../lib/importLimits'

// ---------------------------------------------------------------------------
// Offline CSV parser (RFC-4180-ish). No dependency: Excel users "Save As CSV".
// Handles quoted fields, embedded commas/newlines, doubled quotes, and a BOM.
// ---------------------------------------------------------------------------
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  // Strip a leading UTF-8 BOM.
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text

  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i++ }
        else inQuotes = false
      } else field += c
    } else if (c === '"') {
      inQuotes = true
    } else if (c === ',') {
      row.push(field); field = ''
    } else if (c === '\n') {
      row.push(field); field = ''
      rows.push(row); row = []
    } else if (c === '\r') {
      // swallow; \n handles the row break (and lone \r is rare)
    } else {
      field += c
    }
  }
  // Flush the trailing field/row if the file doesn't end with a newline.
  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  // Drop fully-blank rows.
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''))
}

// ---------------------------------------------------------------------------
// Field schemas per import kind.
// ---------------------------------------------------------------------------
type FieldType = 'string' | 'number' | 'int' | 'enum'

interface FieldDef {
  header: string // canonical CSV header (case-insensitive match)
  key: string // canonical key in the parsed values map
  required?: boolean
  type: FieldType
  enumValues?: readonly string[]
  default?: string
  example: string
}

interface KindSchema {
  fields: FieldDef[]
  dedupeLabel: string
}

const SCHEMAS: Record<ImportKind, KindSchema> = {
  products: {
    dedupeLabel: 'product code (or name)',
    fields: [
      { header: 'Product Code', key: 'productCode', type: 'string', example: 'PARA500' },
      { header: 'Product Name', key: 'productName', required: true, type: 'string', example: 'Paracetamol 500mg' },
      { header: 'Generic Name', key: 'genericName', type: 'string', example: 'Paracetamol' },
      { header: 'HSN', key: 'hsnCode', type: 'string', example: '30049099' },
      { header: 'GST Rate', key: 'gstRatePercent', type: 'number', default: '12', example: '12' },
      { header: 'MRP', key: 'mrp', type: 'number', default: '0', example: '15' },
      { header: 'Purchase Price', key: 'purchasePrice', type: 'number', default: '0', example: '8' },
      { header: 'Selling Price', key: 'sellingPrice', type: 'number', default: '0', example: '12' },
      { header: 'Unit', key: 'unitType', type: 'enum', enumValues: UNIT_TYPES, default: 'STRIP', example: 'STRIP' },
      { header: 'Minimum Stock', key: 'minimumStockLevel', type: 'int', default: '0', example: '20' }
    ]
  },
  customers: {
    dedupeLabel: 'name + phone',
    fields: [
      { header: 'Name', key: 'name', required: true, type: 'string', example: 'Wellness Pharmacy' },
      { header: 'Phone', key: 'phone', type: 'string', example: '+91 99300 11111' },
      { header: 'Address', key: 'address', type: 'string', example: 'Bandra, Mumbai' },
      { header: 'GSTIN', key: 'gstNumber', type: 'string', example: '27WELLN1234P1Z0' },
      { header: 'Type', key: 'customerType', type: 'enum', enumValues: CUSTOMER_TYPES, default: 'PHARMACY', example: 'PHARMACY' }
    ]
  },
  suppliers: {
    dedupeLabel: 'name + phone',
    fields: [
      { header: 'Name', key: 'supplierName', required: true, type: 'string', example: 'Cipla Ltd' },
      { header: 'Phone', key: 'phone', type: 'string', example: '+91 22 2345 6789' },
      { header: 'Address', key: 'address', type: 'string', example: 'Mumbai, Maharashtra' },
      { header: 'GSTIN', key: 'gstNumber', type: 'string', example: '27AAACC1234M1Z2' }
    ]
  }
}

const norm = (s: string): string => s.trim().toLowerCase()

/** Parse a numeric cell, tolerating ₹, commas, % and spaces. Returns NaN on a non-empty bad value. */
function parseNumber(raw: string): number {
  const cleaned = raw.replace(/[₹,%\s]/g, '')
  if (cleaned === '') return NaN
  return Number(cleaned)
}

function assertKind(kind: string): ImportKind {
  if (kind !== 'products' && kind !== 'customers' && kind !== 'suppliers') {
    throw new ValidationError(`Unknown import kind: ${kind}`)
  }
  return kind
}

/** Dedupe key for a parsed row (already-cleaned values). */
function dedupeKey(kind: ImportKind, v: Record<string, string>): string {
  if (kind === 'products') return norm(v.productCode || v.productName)
  if (kind === 'customers') return `${norm(v.name)}|${norm(v.phone)}`
  return `${norm(v.supplierName)}|${norm(v.phone)}`
}

/** Existing-record keys already in the DB, for duplicate detection. */
async function existingKeys(kind: ImportKind): Promise<Set<string>> {
  const prisma = getPrisma()
  const set = new Set<string>()
  if (kind === 'products') {
    const rows = await prisma.product.findMany({ select: { productCode: true, productName: true } })
    for (const r of rows) {
      set.add(norm(r.productCode))
      set.add(norm(r.productName))
    }
  } else if (kind === 'customers') {
    const rows = await prisma.customer.findMany({ select: { name: true, phone: true } })
    for (const r of rows) set.add(`${norm(r.name)}|${norm(r.phone)}`)
  } else {
    const rows = await prisma.supplier.findMany({ select: { supplierName: true, phone: true } })
    for (const r of rows) set.add(`${norm(r.supplierName)}|${norm(r.phone)}`)
  }
  return set
}

/** Core parse + validate, shared by preview and commit. */
async function buildPreview(kind: ImportKind, content: string): Promise<ImportPreview> {
  const schema = SCHEMAS[kind]
  // M3: bound size + row count (content may arrive directly over IPC, not just via pickFile).
  assertImportFileSize(Buffer.byteLength(content, 'utf8'))
  const matrix = parseCsv(content)
  assertImportRowCount(Math.max(0, matrix.length - 1)) // exclude the header row
  const columns = schema.fields.map((f) => f.header)

  if (matrix.length === 0) {
    return { kind, columns, rows: [], totalRows: 0, validRows: 0, errorRows: 0, duplicateRows: 0, canImport: false }
  }

  // Map each canonical field to a column index by matching the header (case-insensitive).
  const header = matrix[0].map((h) => norm(h))
  const colIndex = new Map<string, number>()
  for (const f of schema.fields) {
    const idx = header.indexOf(norm(f.header))
    if (idx >= 0) colIndex.set(f.key, idx)
  }

  const existing = await existingKeys(kind)
  const seenInFile = new Set<string>()
  const rows: ImportRowPreview[] = []
  let validRows = 0
  let errorRows = 0
  let duplicateRows = 0

  for (let r = 1; r < matrix.length; r++) {
    const raw = matrix[r]
    const values: Record<string, string> = {}
    const errors: string[] = []

    for (const f of schema.fields) {
      const idx = colIndex.get(f.key)
      let cell = idx === undefined ? '' : (raw[idx] ?? '').trim()

      if (cell === '' && f.default !== undefined) cell = f.default

      if (f.required && cell === '') {
        errors.push(`${f.header} is required`)
      }
      if (cell !== '') {
        if (f.type === 'number' || f.type === 'int') {
          const n = parseNumber(cell)
          if (Number.isNaN(n)) errors.push(`${f.header} must be a number`)
          else if (n < 0) errors.push(`${f.header} cannot be negative`)
          else if (f.type === 'int' && !Number.isInteger(n)) errors.push(`${f.header} must be a whole number`)
          else cell = String(f.type === 'int' ? Math.trunc(n) : round2(n))
        } else if (f.type === 'enum' && f.enumValues) {
          const upper = cell.toUpperCase()
          if (!f.enumValues.includes(upper)) errors.push(`${f.header} must be one of: ${f.enumValues.join(', ')}`)
          else cell = upper
        }
      }
      values[f.key] = cell
    }

    // Duplicate detection (against the DB, then earlier rows in this file).
    let duplicate: ImportRowPreview['duplicate'] = 'none'
    const key = dedupeKey(kind, values)
    if (key.replace(/\|/g, '') !== '') {
      if (existing.has(key)) duplicate = 'existing'
      else if (seenInFile.has(key)) duplicate = 'file'
      seenInFile.add(key)
    }

    if (errors.length > 0) errorRows++
    if (duplicate !== 'none') duplicateRows++
    if (errors.length === 0 && duplicate === 'none') validRows++

    rows.push({ rowNumber: r, values, errors, duplicate })
  }

  return {
    kind,
    columns,
    rows,
    totalRows: rows.length,
    validRows,
    errorRows,
    duplicateRows,
    canImport: rows.length > 0 && errorRows === 0 && duplicateRows === 0
  }
}

export const importService = {
  /** Write a CSV template (headers + one example row) to a user-chosen location. */
  async template(kindRaw: string): Promise<{ path: string } | null> {
    requireAdmin()
    const kind = assertKind(kindRaw)
    const schema = SCHEMAS[kind]
    const header = schema.fields.map((f) => f.header).join(',')
    const example = schema.fields.map((f) => (/[",\n]/.test(f.example) ? `"${f.example}"` : f.example)).join(',')
    const csv = '﻿' + header + '\r\n' + example + '\r\n'

    const res = await dialog.showSaveDialog({
      title: `Save ${kind} import template`,
      defaultPath: join(app.getPath('documents'), `${kind}-import-template.csv`),
      filters: [{ name: 'CSV', extensions: ['csv'] }]
    })
    if (res.canceled || !res.filePath) return null
    writeFileSync(res.filePath, csv, 'utf8')
    return { path: res.filePath }
  },

  /** Pick a CSV file and return its raw text for preview/commit. */
  async pickFile(): Promise<{ name: string; content: string } | null> {
    requireAdmin()
    const res = await dialog.showOpenDialog({
      title: 'Choose a CSV file to import',
      properties: ['openFile'],
      filters: [{ name: 'CSV', extensions: ['csv'] }]
    })
    if (res.canceled || res.filePaths.length === 0) return null
    const path = res.filePaths[0]
    // M3: reject oversized files before reading them fully into memory.
    assertImportFileSize(statSync(path).size)
    return { name: path.split(/[\\/]/).pop() ?? 'import.csv', content: readFileSync(path, 'utf8') }
  },

  /** Validate without writing. */
  async parse(kindRaw: string, content: string): Promise<ImportPreview> {
    requireAdmin()
    return buildPreview(assertKind(kindRaw), content)
  },

  /**
   * Import everything in ONE transaction — all-or-nothing. Re-validates server-side; if any row
   * is invalid or a duplicate, nothing is written.
   */
  async commit(kindRaw: string, content: string): Promise<ImportResult> {
    requireAdmin()
    const kind = assertKind(kindRaw)
    const preview = await buildPreview(kind, content)
    if (preview.totalRows === 0) throw new ValidationError('The file has no data rows to import')
    if (!preview.canImport) {
      throw new ValidationError(
        `Import blocked: ${preview.errorRows} row(s) with errors, ${preview.duplicateRows} duplicate(s). Fix the file and retry — nothing was imported.`
      )
    }

    const prisma = getPrisma()
    const usedProductCodes = new Set<string>()

    const imported = await prisma.$transaction(async (tx) => {
      let count = 0
      for (const row of preview.rows) {
        const v = row.values
        if (kind === 'products') {
          let code = v.productCode.trim()
          if (code === '') code = await generateProductCode(v.productName, usedProductCodes, tx)
          else usedProductCodes.add(norm(code))
          await tx.product.create({
            data: {
              productCode: code,
              productName: v.productName,
              genericName: v.genericName,
              hsnCode: v.hsnCode,
              gstRatePercent: Number(v.gstRatePercent || 0),
              mrp: Number(v.mrp || 0),
              purchasePrice: Number(v.purchasePrice || 0),
              sellingPrice: Number(v.sellingPrice || 0),
              unitType: v.unitType || 'STRIP',
              minimumStockLevel: Number(v.minimumStockLevel || 0),
              currentStock: 0
            }
          })
        } else if (kind === 'customers') {
          await tx.customer.create({
            data: {
              name: v.name,
              phone: v.phone,
              address: v.address,
              gstNumber: v.gstNumber,
              customerType: v.customerType || 'PHARMACY'
            }
          })
        } else {
          await tx.supplier.create({
            data: {
              supplierName: v.supplierName,
              phone: v.phone,
              address: v.address,
              gstNumber: v.gstNumber
            }
          })
        }
        count++
      }
      return count
    })

    return { kind, imported }
  }
}

/** Generate a unique product code from the name (uppercase alnum), avoiding DB + in-batch clashes. */
async function generateProductCode(
  name: string,
  used: Set<string>,
  tx: { product: { findUnique: (a: { where: { productCode: string } }) => Promise<unknown> } }
): Promise<string> {
  const base = (name.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) || 'PROD')
  let candidate = base
  let n = 1
  // Ensure uniqueness against this batch and the DB.
  // eslint-disable-next-line no-constant-condition
  while (true) {
    if (!used.has(norm(candidate)) && !(await tx.product.findUnique({ where: { productCode: candidate } }))) {
      used.add(norm(candidate))
      return candidate
    }
    n++
    candidate = `${base}-${n}`
  }
}
