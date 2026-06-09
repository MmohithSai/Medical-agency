import { useCallback, useEffect, useState } from 'react'
import type { MissedSaleDTO, MissedSaleQuery, MissedSaleReport } from '@shared/dto'
import { MISSED_SALE_REASONS, MISSED_SALE_STATUS, type MissedSaleStatus } from '@shared/enums'
import { call } from '../../lib/api'
import { exportRegister } from '../../lib/registerExport'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'
import { MissedSaleModal, REASON_LABEL } from './MissedSaleModal'

const fmtDate = (s: string) => new Date(s).toLocaleDateString('en-IN')
const STATUS_LABEL: Record<MissedSaleStatus, string> = { OPEN: 'Open', ORDERED: 'Ordered', FULFILLED: 'Fulfilled', DROPPED: 'Dropped' }
const STATUS_TONE: Record<MissedSaleStatus, string> = { OPEN: 'var(--color-error)', ORDERED: '#b45309', FULFILLED: '#15803d', DROPPED: 'var(--color-mute)' }

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="card p-4"><div className="eyebrow mb-1">{label}</div><div className="text-[20px] font-semibold">{value}</div></div>
}

export function MissedSalesPage() {
  const toast = useToast()
  const [rows, setRows] = useState<MissedSaleDTO[]>([])
  const [report, setReport] = useState<MissedSaleReport | null>(null)
  const [q, setQ] = useState<MissedSaleQuery>({})
  const [modalOpen, setModalOpen] = useState(false)

  const load = useCallback(async () => {
    try {
      const [list, rep] = await Promise.all([
        call('missedSale:list', q),
        call('missedSale:report', q.from && q.to ? { from: q.from, to: q.to } : undefined)
      ])
      setRows(list); setReport(rep)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to load') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  useEffect(() => { const t = setTimeout(load, 160); return () => clearTimeout(t) }, [load])

  const setField = (k: keyof MissedSaleQuery, v: string) => setQ((p) => ({ ...p, [k]: v || undefined }))

  async function setStatus(m: MissedSaleDTO, status: MissedSaleStatus) {
    try { await call('missedSale:setStatus', { id: m.id, status }); toast.success(`Marked ${STATUS_LABEL[status].toLowerCase()}`); load() }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Failed') }
  }

  async function doExport(format: 'pdf' | 'csv') {
    if (rows.length === 0) { toast.info('Nothing to export'); return }
    try {
      const { path } = await exportRegister({
        title: 'Missed Sales Register',
        subtitle: 'Unfulfilled demand — purchase planning input',
        dateRange: q.from && q.to ? { from: q.from, to: q.to } : undefined,
        meta: report ? [
          { label: 'Occurrences', value: String(report.totalOccurrences) },
          { label: 'Units missed', value: String(report.totalUnitsMissed) },
          { label: 'Still open', value: String(report.openCount) }
        ] : undefined,
        columns: [
          { header: 'Date', value: (r) => fmtDate(r.date) },
          { header: 'Product', value: (r) => r.productText },
          { header: 'Strength', value: (r) => r.strength },
          { header: 'Qty', value: (r) => r.quantity, align: 'right' },
          { header: 'Reason', value: (r) => REASON_LABEL[r.reason] },
          { header: 'Customer', value: (r) => r.customerName },
          { header: 'Status', value: (r) => STATUS_LABEL[r.status] }
        ],
        rows, format, fileBaseName: 'missed-sales'
      })
      toast.success(`Exported (${format.toUpperCase()})`); console.log(path)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Export failed') }
  }

  return (
    <Page title="Missed Sales" subtitle="Demand you couldn't fulfil — what to stock next" actions={
      <>
        <button className="btn btn-secondary" onClick={() => doExport('pdf')}>Export PDF</button>
        <button className="btn btn-secondary" onClick={() => doExport('csv')}>Export Excel</button>
        <button className="btn btn-primary" onClick={() => setModalOpen(true)}>Capture missed sale</button>
      </>
    }>
      {report && (
        <div className="grid grid-cols-3 gap-3 mb-4">
          <Stat label="Occurrences" value={String(report.totalOccurrences)} />
          <Stat label="Units missed" value={String(report.totalUnitsMissed)} />
          <Stat label="Still open" value={String(report.openCount)} />
        </div>
      )}

      {report && report.rows.length > 0 && (
        <div className="card mb-4 p-4">
          <div className="eyebrow mb-2">Most-missed products</div>
          <div className="flex flex-wrap gap-2">
            {report.rows.slice(0, 8).map((r) => (
              <div key={r.productKey} className="px-3 py-1.5 rounded-md text-[13px] border" style={{ borderColor: 'var(--color-hairline)', background: 'var(--color-canvas-soft)' }}>
                <span className="font-medium">{r.productText}{r.strength ? ` ${r.strength}` : ''}</span>
                <span className="text-[var(--color-mute)]"> · {r.occurrences}× · {r.unitsMissed} units</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card mb-4 p-3 grid grid-cols-4 gap-3">
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">From</span><input className="input h-9" type="date" value={q.from ?? ''} onChange={(e) => setField('from', e.target.value)} /></label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">To</span><input className="input h-9" type="date" value={q.to ?? ''} onChange={(e) => setField('to', e.target.value)} /></label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">Status</span>
          <select className="input h-9" value={q.status ?? ''} onChange={(e) => setField('status', e.target.value)}>
            <option value="">All</option>
            {MISSED_SALE_STATUS.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">Reason</span>
          <select className="input h-9" value={q.reason ?? ''} onChange={(e) => setField('reason', e.target.value)}>
            <option value="">All</option>
            {MISSED_SALE_REASONS.map((r) => <option key={r} value={r}>{REASON_LABEL[r]}</option>)}
          </select>
        </label>
      </div>

      <div className="card overflow-hidden">
        <table className="w-full border-collapse">
          <thead><tr>
            <th className="th">Date</th><th className="th">Product</th><th className="th text-right">Qty</th>
            <th className="th">Reason</th><th className="th">Customer</th><th className="th">Status</th><th className="th"></th>
          </tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td className="td text-[var(--color-mute)] py-8 text-center" colSpan={7}>No missed sales for this filter.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-[var(--color-canvas-soft)]">
                <td className="td text-[13px]">{fmtDate(r.date)}</td>
                <td className="td">{r.productText}{r.strength && <span className="text-[var(--color-mute)]"> · {r.strength}</span>}</td>
                <td className="td text-right">{r.quantity}</td>
                <td className="td text-[13px]">{REASON_LABEL[r.reason]}</td>
                <td className="td text-[13px]">{r.customerName || '—'}</td>
                <td className="td"><span className="text-[12px] font-medium" style={{ color: STATUS_TONE[r.status] }}>{STATUS_LABEL[r.status]}</span></td>
                <td className="td text-right whitespace-nowrap">
                  {r.status === 'OPEN' && <button className="text-[12px] text-[#b45309] hover:underline mr-2" onClick={() => setStatus(r, 'ORDERED')}>Ordered</button>}
                  {(r.status === 'OPEN' || r.status === 'ORDERED') && <button className="text-[12px] text-[#15803d] hover:underline mr-2" onClick={() => setStatus(r, 'FULFILLED')}>Fulfilled</button>}
                  {r.status !== 'DROPPED' && r.status !== 'FULFILLED' && <button className="text-[12px] text-[var(--color-mute)] hover:text-[var(--color-ink)]" onClick={() => setStatus(r, 'DROPPED')}>Drop</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <MissedSaleModal open={modalOpen} onClose={() => setModalOpen(false)} onDone={() => { setModalOpen(false); load() }} />
    </Page>
  )
}
