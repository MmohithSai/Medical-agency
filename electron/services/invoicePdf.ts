import { app, BrowserWindow, shell } from 'electron'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { InvoiceDTO, SettingsDTO } from '@shared/dto'
import { saleService } from './saleService'
import { settingsService } from './settingsService'
import { buyerBlock } from '../lib/invoiceBuyerBlock'
import { HARDENED_PRINT_WEBPREFERENCES, hardenPrintWindow } from '../lib/printWindow'
import { formatINR, amountInWords, round2 } from '@shared/money'

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function taxSummaryRows(inv: InvoiceDTO): string {
  const byRate = new Map<number, { taxable: number; cgst: number; sgst: number; igst: number }>()
  for (const li of inv.lineItems) {
    const e = byRate.get(li.gstRatePercent) ?? { taxable: 0, cgst: 0, sgst: 0, igst: 0 }
    e.taxable = round2(e.taxable + li.taxableValue)
    e.cgst = round2(e.cgst + li.cgst)
    e.sgst = round2(e.sgst + li.sgst)
    e.igst = round2(e.igst + li.igst)
    byRate.set(li.gstRatePercent, e)
  }
  return [...byRate.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(
      ([rate, e]) =>
        `<tr><td>${rate}%</td><td class="r">${formatINR(e.taxable)}</td>${
          inv.isInterState
            ? `<td class="r">${formatINR(e.igst)}</td>`
            : `<td class="r">${formatINR(e.cgst)}</td><td class="r">${formatINR(e.sgst)}</td>`
        }</tr>`
    )
    .join('')
}

function buildHtml(inv: InvoiceDTO, s: SettingsDTO): string {
  const lineRows = inv.lineItems
    .map(
      (li, i) => `<tr>
        <td>${i + 1}</td>
        <td>${esc(li.productName)}</td>
        <td>${esc(li.hsnCode)}</td>
        <td>${esc(li.batchNumber)}</td>
        <td>${new Date(li.expiryDate).toLocaleDateString('en-IN')}</td>
        <td class="r">${formatINR(li.mrp)}</td>
        <td class="r">${li.quantity}</td>
        <td class="r">${formatINR(li.sellingPrice)}</td>
        <td class="r">${li.discountPercent ? li.discountPercent + '%' : '—'}${li.discount ? '<br><span style="color:#888;font-size:10px;">' + formatINR(li.discount) + '</span>' : ''}</td>
        <td class="r">${li.gstRatePercent}%</td>
        <td class="r">${formatINR(li.taxableValue)}</td>
        <td class="r">${formatINR(li.lineTotal)}</td>
      </tr>`
    )
    .join('')

  const taxHead = inv.isInterState
    ? '<th>Rate</th><th class="r">Taxable</th><th class="r">IGST</th>'
    : '<th>Rate</th><th class="r">Taxable</th><th class="r">CGST</th><th class="r">SGST</th>'

  return `<!doctype html><html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, 'Segoe UI', Arial, sans-serif; color:#171717; font-size:12px; margin:24px; }
    h1 { font-size:20px; margin:0; }
    .muted { color:#666; }
    .head { display:flex; justify-content:space-between; border-bottom:2px solid #171717; padding-bottom:10px; }
    .title { text-align:right; }
    .meta { display:flex; justify-content:space-between; margin:14px 0; gap:24px; }
    .box { border:1px solid #ddd; border-radius:6px; padding:10px; flex:1; }
    table { width:100%; border-collapse:collapse; margin-top:8px; }
    th, td { border:1px solid #e3e3e3; padding:5px 7px; text-align:left; }
    th { background:#f5f5f5; font-size:11px; text-transform:uppercase; letter-spacing:.03em; }
    .r { text-align:right; }
    .totals { width:320px; margin-left:auto; margin-top:10px; }
    .grand { font-size:15px; font-weight:700; }
    .words { margin-top:6px; font-style:italic; }
    .foot { margin-top:28px; display:flex; justify-content:space-between; font-size:11px; color:#666; }
    .cancelled { color:#c50000; font-weight:700; border:2px solid #c50000; padding:2px 8px; border-radius:4px; }
  </style></head><body>
    <div class="head">
      <div>
        <h1>${esc(s.agencyName || 'Medical Agency')}</h1>
        <div class="muted">${esc(s.address)}</div>
        <div class="muted">${s.phone ? 'Ph: ' + esc(s.phone) : ''} ${s.email ? '· ' + esc(s.email) : ''}</div>
        <div><b>GSTIN:</b> ${esc(s.gstNumber)} &nbsp; <b>D.L. No:</b> ${esc(s.drugLicenseNumber)}</div>
      </div>
      <div class="title">
        <div style="font-size:16px;font-weight:700;">TAX INVOICE</div>
        <div><b>${esc(inv.invoiceNumber)}</b></div>
        <div class="muted">${new Date(inv.date).toLocaleDateString('en-IN')}</div>
        ${inv.status === 'CANCELLED' ? '<div class="cancelled">CANCELLED</div>' : ''}
      </div>
    </div>

    <div class="meta">
      <div class="box"><b>Bill To</b><br>${buyerBlock(inv)}</div>
      <div class="box"><b>Supply</b><br>${inv.isInterState ? 'Inter-state (IGST)' : 'Intra-state (CGST + SGST)'}</div>
    </div>

    <table>
      <thead><tr><th>#</th><th>Product</th><th>HSN</th><th>Batch</th><th>Expiry</th><th class="r">MRP</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Disc</th><th class="r">GST</th><th class="r">Taxable</th><th class="r">Total</th></tr></thead>
      <tbody>${lineRows}</tbody>
    </table>

    <table class="totals">
      <thead><tr>${taxHead}</tr></thead>
      <tbody>${taxSummaryRows(inv)}</tbody>
    </table>

    <table class="totals">
      <tr><td>Taxable total</td><td class="r">${formatINR(inv.taxableTotal)}</td></tr>
      <tr><td>Total tax</td><td class="r">${formatINR(inv.taxTotal)}</td></tr>
      <tr><td>Round off</td><td class="r">${formatINR(inv.roundOff)}</td></tr>
      <tr class="grand"><td>Grand total</td><td class="r">${formatINR(inv.grandTotal)}</td></tr>
    </table>
    <div class="words"><b>Amount in words:</b> ${amountInWords(inv.grandTotal)}</div>

    <div class="foot">
      <div>Goods once sold will not be taken back unless defective. Subject to local jurisdiction.</div>
      <div style="text-align:right;">For ${esc(s.agencyName || 'Medical Agency')}<br><br>Authorised Signatory</div>
    </div>
  </body></html>`
}

export async function generateInvoicePdf(id: string): Promise<{ path: string }> {
  const inv = await saleService.get(id)
  const settings = await settingsService.get()
  const html = buildHtml(inv, settings)

  const win = new BrowserWindow({ show: false, webPreferences: { ...HARDENED_PRINT_WEBPREFERENCES } })
  hardenPrintWindow(win)
  try {
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
    const pdf = await win.webContents.printToPDF({ printBackground: true, pageSize: 'A4' })
    const dir = join(app.getPath('userData'), 'invoices')
    mkdirSync(dir, { recursive: true })
    const safe = inv.invoiceNumber.replace(/[^a-z0-9-_]/gi, '_')
    const path = join(dir, `${safe}.pdf`)
    writeFileSync(path, pdf)
    void shell.openPath(path)
    return { path }
  } finally {
    win.destroy()
  }
}
