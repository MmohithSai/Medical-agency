import { app, BrowserWindow, shell } from 'electron'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { RegisterExportRequest, SettingsDTO } from '@shared/dto'
import { settingsService } from './settingsService'
import { registerExportSchema } from './validation'

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function timestamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

function slug(s: string): string {
  return s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'register'
}

function exportsDir(): string {
  const dir = join(app.getPath('userData'), 'exports')
  mkdirSync(dir, { recursive: true })
  return dir
}

/** RFC-4180 CSV cell. */
function csvCell(value: string | number): string {
  const s = String(value ?? '')
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function buildCsv(req: RegisterExportRequest): string {
  const lines: string[] = []
  lines.push([req.title].map(csvCell).join(','))
  if (req.dateRange) lines.push(csvCell(`Period: ${req.dateRange.from} to ${req.dateRange.to}`))
  for (const m of req.meta ?? []) lines.push([m.label, m.value].map(csvCell).join(','))
  lines.push('') // blank separator
  lines.push(req.columns.map((c) => csvCell(c.header)).join(','))
  for (const row of req.rows) lines.push(row.map(csvCell).join(','))
  // BOM so Excel reads UTF-8 (₹, etc.) correctly.
  return '﻿' + lines.join('\r\n')
}

function buildHtml(req: RegisterExportRequest, s: SettingsDTO): string {
  const head = req.columns
    .map((c) => `<th class="${c.align === 'right' ? 'r' : ''}">${esc(c.header)}</th>`)
    .join('')
  const body = req.rows
    .map(
      (row) =>
        `<tr>${req.columns
          .map((c, i) => `<td class="${c.align === 'right' ? 'r' : ''}">${esc(String(row[i] ?? ''))}</td>`)
          .join('')}</tr>`
    )
    .join('')
  const metaRows = (req.meta ?? [])
    .map((m) => `<div><b>${esc(m.label)}:</b> ${esc(m.value)}</div>`)
    .join('')

  return `<!doctype html><html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, 'Segoe UI', Arial, sans-serif; color:#171717; font-size:11px; margin:22px; }
    h1 { font-size:18px; margin:0; }
    .muted { color:#666; }
    .head { display:flex; justify-content:space-between; border-bottom:2px solid #171717; padding-bottom:8px; }
    .title { text-align:right; }
    .meta { margin:10px 0; font-size:11px; color:#444; display:flex; gap:18px; flex-wrap:wrap; }
    table { width:100%; border-collapse:collapse; margin-top:8px; }
    th, td { border:1px solid #d9d9d9; padding:4px 6px; text-align:left; vertical-align:top; }
    th { background:#f5f5f5; font-size:10px; text-transform:uppercase; letter-spacing:.03em; }
    .r { text-align:right; }
    tbody tr:nth-child(even) { background:#fafafa; }
    .foot { margin-top:18px; font-size:10px; color:#777; display:flex; justify-content:space-between; }
    .empty { padding:18px; text-align:center; color:#888; }
  </style></head><body>
    <div class="head">
      <div>
        <h1>${esc(s.agencyName || 'Medical Agency')}</h1>
        <div class="muted">${esc(s.address)}</div>
        <div class="muted">${s.gstNumber ? '<b>GSTIN:</b> ' + esc(s.gstNumber) : ''} ${s.drugLicenseNumber ? '&nbsp; <b>D.L. No:</b> ' + esc(s.drugLicenseNumber) : ''}</div>
      </div>
      <div class="title">
        <div style="font-size:15px;font-weight:700;">${esc(req.title)}</div>
        ${req.subtitle ? `<div class="muted">${esc(req.subtitle)}</div>` : ''}
        ${req.dateRange ? `<div class="muted">${esc(req.dateRange.from)} → ${esc(req.dateRange.to)}</div>` : ''}
        <div class="muted">Generated ${new Date().toLocaleString('en-IN')}</div>
      </div>
    </div>
    ${metaRows ? `<div class="meta">${metaRows}</div>` : ''}
    <table>
      <thead><tr>${head}</tr></thead>
      <tbody>${body || `<tr><td class="empty" colspan="${req.columns.length}">No records for this period.</td></tr>`}</tbody>
    </table>
    <div class="foot">
      <div>${esc(req.rows.length.toString())} record(s)</div>
      <div>For ${esc(s.agencyName || 'Medical Agency')}</div>
    </div>
  </body></html>`
}

async function writePdf(req: RegisterExportRequest, path: string): Promise<void> {
  const settings = await settingsService.get()
  const html = buildHtml(req, settings)
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } })
  try {
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
    const pdf = await win.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      landscape: req.columns.length > 6 // wide registers print better landscape
    })
    writeFileSync(path, pdf)
  } finally {
    win.destroy()
  }
}

export const registerExportService = {
  /**
   * Shared exporter for every register/report. Renders a pre-resolved table to a
   * locally-saved PDF or CSV (Excel-compatible), opens it, and returns its path.
   * Fully offline — no network, no external fonts.
   */
  async export(input: RegisterExportRequest): Promise<{ path: string }> {
    const req = registerExportSchema.parse(input) as RegisterExportRequest
    const base = slug(req.fileBaseName || req.title)
    const dir = exportsDir()
    if (req.format === 'csv') {
      const path = join(dir, `${base}-${timestamp()}.csv`)
      writeFileSync(path, buildCsv(req), 'utf8')
      void shell.openPath(path)
      return { path }
    }
    const path = join(dir, `${base}-${timestamp()}.pdf`)
    await writePdf(req, path)
    void shell.openPath(path)
    return { path }
  }
}
