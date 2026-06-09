import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { RegisterExportColumn } from '@shared/dto'
import { formatINR } from '@shared/money'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'

const fmtDate = (s: string) => new Date(s).toLocaleDateString('en-IN')
const thisMonth = () => new Date().toISOString().slice(0, 7)
function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number)
  return {
    from: new Date(y, m - 1, 1, 0, 0, 0, 0).toISOString(),
    to: new Date(y, m, 0, 23, 59, 59, 999).toISOString()
  }
}

type ReportType = 'sales' | 'gst' | 'purchases' | 'inventory' | 'expiry' | 'damage' | 'expenses' | 'cash'

const REPORTS: { id: ReportType; label: string; dated: boolean }[] = [
  { id: 'sales', label: 'Sales', dated: true },
  { id: 'gst', label: 'GST summary', dated: true },
  { id: 'purchases', label: 'Purchases', dated: true },
  { id: 'inventory', label: 'Inventory', dated: false },
  { id: 'expiry', label: 'Expiry / Returns', dated: true },
  { id: 'damage', label: 'Damage', dated: true },
  { id: 'expenses', label: 'Expenses', dated: true },
  { id: 'cash', label: 'Cash register', dated: true }
]

interface Card { label: string; value: string; tone?: 'pos' | 'neg' }
interface ReportView {
  title: string
  subtitle?: string
  cards: Card[]
  columns: RegisterExportColumn[]
  rows: (string | number)[][]
  meta?: { label: string; value: string }[]
  fileBaseName: string
  note?: ReactNode
}

export function ReportsPage() {
  const toast = useToast()
  const [type, setType] = useState<ReportType>('sales')
  const [month, setMonth] = useState(thisMonth())
  const [view, setView] = useState<ReportView | null>(null)
  const [loading, setLoading] = useState(false)

  const dated = REPORTS.find((r) => r.id === type)?.dated ?? true

  const load = useCallback(async () => {
    setLoading(true)
    const range = monthRange(month)
    try {
      setView(await buildReport(type, range))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to build report'); setView(null)
    } finally { setLoading(false) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, month])

  useEffect(() => { load() }, [load])

  async function doExport(format: 'pdf' | 'csv') {
    if (!view || view.rows.length === 0) { toast.info('Nothing to export'); return }
    const range = monthRange(month)
    try {
      const { path } = await call('register:export', {
        title: view.title,
        subtitle: view.subtitle,
        dateRange: dated ? { from: range.from, to: range.to } : undefined,
        meta: view.meta,
        columns: view.columns,
        rows: view.rows,
        format,
        fileBaseName: view.fileBaseName
      })
      toast.success(`Report exported (${format.toUpperCase()})`); console.log(path)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Export failed') }
  }

  return (
    <Page title="Reports" subtitle="Date-range summaries across the business — export to PDF or Excel" actions={
      <>
        <button className="btn btn-secondary" onClick={() => doExport('pdf')} disabled={!view}>Export PDF</button>
        <button className="btn btn-secondary" onClick={() => doExport('csv')} disabled={!view}>Export Excel</button>
      </>
    }>
      <div className="flex flex-wrap gap-2 mb-4">
        {REPORTS.map((r) => (
          <button key={r.id} onClick={() => setType(r.id)}
            className={`px-3 py-1.5 rounded-md text-[13px] border transition-colors ${type === r.id ? 'bg-[var(--color-canvas-soft-2)] text-[var(--color-ink)] font-medium' : 'text-[var(--color-body)] hover:bg-[var(--color-canvas-soft)]'}`}
            style={{ borderColor: 'var(--color-hairline)' }}>
            {r.label}
          </button>
        ))}
      </div>

      <div className="card mb-4 p-3 flex items-end gap-3">
        {dated ? (
          <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">Month</span>
            <input className="input h-9 w-[170px]" type="month" value={month} onChange={(e) => setMonth(e.target.value || thisMonth())} />
          </label>
        ) : (
          <div className="text-[13px] text-[var(--color-mute)]">Current snapshot — not date-ranged.</div>
        )}
      </div>

      {loading && <div className="text-[var(--color-mute)] py-8 text-center">Building report…</div>}

      {!loading && view && (
        <>
          {view.cards.length > 0 && (
            <div className="grid gap-3 mb-4" style={{ gridTemplateColumns: `repeat(${Math.min(view.cards.length, 4)}, minmax(0, 1fr))` }}>
              {view.cards.map((c) => (
                <div key={c.label} className="card p-4">
                  <div className="eyebrow mb-1">{c.label}</div>
                  <div className="text-[20px] font-semibold" style={c.tone === 'neg' ? { color: 'var(--color-error)' } : c.tone === 'pos' ? { color: '#15803d' } : undefined}>{c.value}</div>
                </div>
              ))}
            </div>
          )}

          {view.note && <div className="mb-4">{view.note}</div>}

          <div className="card overflow-hidden">
            <table className="w-full border-collapse">
              <thead><tr>{view.columns.map((c, i) => <th key={i} className={`th ${c.align === 'right' ? 'text-right' : ''}`}>{c.header}</th>)}</tr></thead>
              <tbody>
                {view.rows.length === 0 && <tr><td className="td text-[var(--color-mute)] py-8 text-center" colSpan={view.columns.length}>No data for this period.</td></tr>}
                {view.rows.map((row, ri) => (
                  <tr key={ri} className="hover:bg-[var(--color-canvas-soft)]">
                    {row.map((cell, ci) => <td key={ci} className={`td text-[13px] ${view.columns[ci]?.align === 'right' ? 'text-right' : ''}`}>{cell}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Page>
  )
}

/** Builds a pre-resolved report view (cells shared by the on-screen table and the exporter). */
async function buildReport(type: ReportType, range: { from: string; to: string }): Promise<ReportView> {
  switch (type) {
    case 'sales': {
      const r = await call('report:sales', range)
      return {
        title: 'Sales Report', subtitle: 'Invoices in the period (totals count ACTIVE invoices)',
        cards: [
          { label: 'Invoices', value: String(r.invoiceCount) },
          { label: 'Taxable value', value: formatINR(r.taxableTotal) },
          { label: 'GST', value: formatINR(r.taxTotal) },
          { label: 'Grand total', value: formatINR(r.grandTotal), tone: 'pos' }
        ],
        columns: [
          { header: 'Date' }, { header: 'Invoice' }, { header: 'Customer' },
          { header: 'Taxable', align: 'right' }, { header: 'GST', align: 'right' }, { header: 'Total', align: 'right' }, { header: 'Status' }
        ],
        rows: r.rows.map((x) => [fmtDate(x.date), x.invoiceNumber, x.customerName, formatINR(x.taxableTotal), formatINR(x.taxTotal), formatINR(x.grandTotal), x.status]),
        meta: [{ label: 'Invoices', value: String(r.invoiceCount) }, { label: 'Grand total', value: formatINR(r.grandTotal) }],
        fileBaseName: 'sales-report'
      }
    }
    case 'gst': {
      const r = await call('report:gst', range)
      return {
        title: 'GST Summary', subtitle: 'Output tax by rate, estimated input tax & credit-note reversals — captured, not filed',
        cards: [
          { label: 'Output tax', value: formatINR(r.outputTaxTotal) },
          { label: 'Est. input tax (ITC)', value: formatINR(r.estimatedInputTax) },
          { label: 'Credit notes (ITC rev.)', value: formatINR(r.itcReversedTotal) },
          { label: 'Net output tax', value: formatINR(r.netOutputTax), tone: r.netOutputTax >= 0 ? undefined : 'neg' }
        ],
        columns: [
          { header: 'GST rate' }, { header: 'Taxable', align: 'right' }, { header: 'CGST', align: 'right' },
          { header: 'SGST', align: 'right' }, { header: 'IGST', align: 'right' }, { header: 'Total tax', align: 'right' }
        ],
        rows: r.outputByRate.map((x) => [`${x.rate}%`, formatINR(x.taxableValue), formatINR(x.cgst), formatINR(x.sgst), formatINR(x.igst), formatINR(x.tax)]),
        meta: [
          { label: 'Output taxable', value: formatINR(r.outputTaxableTotal) },
          { label: 'Output CGST', value: formatINR(r.outputCgst) },
          { label: 'Output SGST', value: formatINR(r.outputSgst) },
          { label: 'Output IGST', value: formatINR(r.outputIgst) },
          { label: 'Output tax total', value: formatINR(r.outputTaxTotal) },
          { label: 'Estimated input tax', value: formatINR(r.estimatedInputTax) },
          { label: 'Credit notes received', value: formatINR(r.creditNoteTotal) },
          { label: 'ITC reversed', value: formatINR(r.itcReversedTotal) },
          { label: 'Net output tax', value: formatINR(r.netOutputTax) }
        ],
        fileBaseName: 'gst-summary',
        note: <p className="text-[12px] text-[var(--color-mute)] card p-3">Input tax is a derived estimate (product GST rate × purchase value). GST here is <strong>captured and reported, not filed</strong> — e-filing / IRP e-invoicing stays V2.</p>
      }
    }
    case 'purchases': {
      const r = await call('report:purchases', range)
      return {
        title: 'Purchase Report', subtitle: 'Active purchases in the period',
        cards: [
          { label: 'Purchases', value: String(r.purchaseCount) },
          { label: 'Total value', value: formatINR(r.totalAmount) },
          { label: 'Est. input tax', value: formatINR(r.estimatedInputTax) }
        ],
        columns: [{ header: 'Date' }, { header: 'Supplier' }, { header: 'Reference' }, { header: 'Amount', align: 'right' }, { header: 'Est. input tax', align: 'right' }],
        rows: r.rows.map((x) => [fmtDate(x.date), x.supplierName, x.referenceNo, formatINR(x.totalAmount), formatINR(x.estimatedInputTax)]),
        meta: [{ label: 'Total value', value: formatINR(r.totalAmount) }, { label: 'Est. input tax', value: formatINR(r.estimatedInputTax) }],
        fileBaseName: 'purchase-report'
      }
    }
    case 'inventory': {
      const r = await call('report:inventory', undefined)
      return {
        title: 'Inventory Report', subtitle: 'Current stock snapshot at purchase price',
        cards: [
          { label: 'Products', value: String(r.productCount) },
          { label: 'Stock value', value: formatINR(r.totalStockValue), tone: 'pos' },
          { label: 'Low stock', value: String(r.lowStockCount), tone: r.lowStockCount ? 'neg' : undefined },
          { label: 'Out of stock', value: String(r.outOfStockCount), tone: r.outOfStockCount ? 'neg' : undefined }
        ],
        columns: [{ header: 'Code' }, { header: 'Product' }, { header: 'Stock', align: 'right' }, { header: 'Min', align: 'right' }, { header: 'Buy price', align: 'right' }, { header: 'Stock value', align: 'right' }, { header: 'Flag' }],
        rows: r.rows.map((x) => [x.productCode, x.productName, x.currentStock, x.minimumStockLevel, formatINR(x.purchasePrice), formatINR(x.stockValue), x.currentStock <= 0 ? 'OUT' : x.low ? 'LOW' : '']),
        meta: [{ label: 'Stock value', value: formatINR(r.totalStockValue) }, { label: 'Low stock', value: String(r.lowStockCount) }],
        fileBaseName: 'inventory-report'
      }
    }
    case 'expiry': {
      const r = await call('goodsReturn:report', range)
      return {
        title: 'Expiry / Returns Report', subtitle: 'Goods returned, destroyed & written off',
        cards: [
          { label: 'Stock value lost', value: formatINR(r.totalLost), tone: 'neg' },
          { label: 'Recovered (credit notes)', value: formatINR(r.totalRecovered), tone: 'pos' },
          { label: 'Net loss', value: formatINR(r.totalNetLoss), tone: 'neg' },
          { label: 'Pending credit notes', value: String(r.pendingCreditNotes) }
        ],
        columns: [{ header: 'Month' }, { header: 'Lost value', align: 'right' }, { header: 'Recovered', align: 'right' }, { header: 'Net loss', align: 'right' }],
        rows: r.rows.map((x) => [x.month, formatINR(x.lostValue), formatINR(x.recoveredValue), formatINR(x.netLoss)]),
        meta: [{ label: 'Net loss', value: formatINR(r.totalNetLoss) }, { label: 'Pending credit notes', value: String(r.pendingCreditNotes) }],
        fileBaseName: 'expiry-return-report'
      }
    }
    case 'damage': {
      const r = await call('damage:report', range)
      return {
        title: 'Damage Report', subtitle: 'Shrinkage — breakage, part-packs & cold-chain write-offs',
        cards: [
          { label: 'Entries', value: String(r.totalEntries) },
          { label: 'Units written off', value: String(r.totalUnitsLost) },
          { label: 'Shrinkage value', value: formatINR(r.totalShrinkageValue), tone: 'neg' }
        ],
        columns: [{ header: 'Month' }, { header: 'Entries', align: 'right' }, { header: 'Units lost', align: 'right' }, { header: 'Shrinkage value', align: 'right' }],
        rows: r.rows.map((x) => [x.month, x.entries, x.unitsLost, formatINR(x.shrinkageValue)]),
        meta: [{ label: 'Shrinkage value', value: formatINR(r.totalShrinkageValue) }],
        fileBaseName: 'damage-report'
      }
    }
    case 'expenses': {
      const r = await call('expense:report', range)
      return {
        title: 'Expense Report', subtitle: 'Operational spend by category',
        cards: [
          { label: 'Total spend', value: formatINR(r.totalAmount), tone: 'neg' },
          { label: 'Entries', value: String(r.totalCount) },
          { label: 'Recurring items', value: String(r.recurringCount) }
        ],
        columns: [{ header: 'Category' }, { header: 'Entries', align: 'right' }, { header: 'Total', align: 'right' }],
        rows: r.byCategory.map((x) => [x.category, x.count, formatINR(x.total)]),
        meta: [{ label: 'Total spend', value: formatINR(r.totalAmount) }],
        fileBaseName: 'expense-report'
      }
    }
    case 'cash': {
      const r = await call('cash:report', range)
      return {
        title: 'Cash Register Report', subtitle: 'Daily cash position',
        cards: [
          { label: 'Cash sales', value: formatINR(r.totalCashSales), tone: 'pos' },
          { label: 'Cash expenses', value: formatINR(r.totalCashExpenses), tone: 'neg' },
          { label: 'Net variance', value: formatINR(r.totalVariance), tone: Math.abs(r.totalVariance) > 0.009 ? 'neg' : undefined },
          { label: 'Days closed', value: String(r.daysClosed) }
        ],
        columns: [{ header: 'Date' }, { header: 'Opening', align: 'right' }, { header: 'Cash sales', align: 'right' }, { header: 'Cash exp.', align: 'right' }, { header: 'Expected', align: 'right' }, { header: 'Actual', align: 'right' }, { header: 'Variance', align: 'right' }, { header: 'Status' }],
        rows: r.rows.map((x) => [fmtDate(x.date), formatINR(x.openingCash), formatINR(x.cashSalesTotal), formatINR(x.cashExpensesTotal), formatINR(x.expectedClosing), formatINR(x.actualClosing), formatINR(x.variance), x.status]),
        meta: [{ label: 'Cash sales', value: formatINR(r.totalCashSales) }, { label: 'Net variance', value: formatINR(r.totalVariance) }],
        fileBaseName: 'cash-report'
      }
    }
  }
}
