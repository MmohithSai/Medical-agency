import { useCallback, useEffect, useState } from 'react'
import type { GoodsReturnDTO, GoodsReturnQuery, GoodsReturnReport } from '@shared/dto'
import { GOODS_RETURN_TYPES, CREDIT_NOTE_STATUS, type GoodsReturnType } from '@shared/enums'
import { formatINR } from '@shared/money'
import { call } from '../../lib/api'
import { exportRegister } from '../../lib/registerExport'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'
import { CreditNoteModal } from './CreditNoteModal'

const fmtDate = (s: string) => new Date(s).toLocaleDateString('en-IN')
const TYPE_LABEL: Record<GoodsReturnType, string> = { RETURN_TO_SUPPLIER: 'Return to supplier', DESTROYED: 'Destroyed', WRITE_OFF: 'Write-off' }

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'loss' | 'ok' }) {
  return (
    <div className="card p-4">
      <div className="eyebrow mb-1">{label}</div>
      <div className={`text-[20px] font-semibold ${tone === 'loss' ? 'text-[var(--color-error)]' : ''}`}>{value}</div>
    </div>
  )
}

export function ExpiryReturnRegisterPage() {
  const toast = useToast()
  const [rows, setRows] = useState<GoodsReturnDTO[]>([])
  const [report, setReport] = useState<GoodsReturnReport | null>(null)
  const [q, setQ] = useState<GoodsReturnQuery>({})
  const [creditFor, setCreditFor] = useState<GoodsReturnDTO | null>(null)

  const load = useCallback(async () => {
    try {
      const [list, rep] = await Promise.all([
        call('goodsReturn:list', q),
        call('goodsReturn:report', q.from && q.to ? { from: q.from, to: q.to } : undefined)
      ])
      setRows(list); setReport(rep)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to load') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  useEffect(() => { const t = setTimeout(load, 160); return () => clearTimeout(t) }, [load])

  const setField = (k: keyof GoodsReturnQuery, v: string) => setQ((p) => ({ ...p, [k]: v || undefined }))

  async function doExport(format: 'pdf' | 'csv') {
    if (rows.length === 0) { toast.info('Nothing to export'); return }
    try {
      const { path } = await exportRegister({
        title: 'Expiry / Goods-Return Register',
        subtitle: 'Returns, disposals & write-offs with credit-note follow-up',
        dateRange: q.from && q.to ? { from: q.from, to: q.to } : undefined,
        meta: report ? [
          { label: 'Stock value removed', value: formatINR(report.totalLost) },
          { label: 'Recovered (credit notes)', value: formatINR(report.totalRecovered) },
          { label: 'Net loss', value: formatINR(report.totalNetLoss) }
        ] : undefined,
        columns: [
          { header: 'Date', value: (r) => fmtDate(r.createdAt) },
          { header: 'Type', value: (r) => TYPE_LABEL[r.type] },
          { header: 'Product', value: (r) => r.productNameSnapshot },
          { header: 'Batch', value: (r) => r.batchNumber },
          { header: 'Expiry', value: (r) => fmtDate(r.expirySnapshot) },
          { header: 'Qty', value: (r) => r.quantity, align: 'right' },
          { header: 'Supplier', value: (r) => r.supplierName },
          { header: 'Cost value', value: (r) => formatINR(r.costValue), align: 'right' },
          { header: 'Credit note', value: (r) => r.creditNoteRef || (r.creditNoteStatus === 'AWAITING' ? 'AWAITING' : '—') },
          { header: 'CN amount', value: (r) => (r.creditNoteAmount != null ? formatINR(r.creditNoteAmount) : '—'), align: 'right' },
          { header: 'ITC reversed', value: (r) => (r.itcReversedAmount != null ? formatINR(r.itcReversedAmount) : '—'), align: 'right' }
        ],
        rows,
        format,
        fileBaseName: 'expiry-return-register'
      })
      toast.success(`Register exported (${format.toUpperCase()})`)
      console.log(path)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Export failed') }
  }

  return (
    <Page title="Expiry / Return Register" subtitle="Returns, disposals & write-offs · credit-note follow-up" actions={
      <>
        <button className="btn btn-secondary" onClick={() => doExport('pdf')}>Export PDF</button>
        <button className="btn btn-secondary" onClick={() => doExport('csv')}>Export Excel</button>
      </>
    }>
      {report && (
        <div className="grid grid-cols-4 gap-3 mb-4">
          <Stat label="Stock value removed" value={formatINR(report.totalLost)} />
          <Stat label="Recovered (credit notes)" value={formatINR(report.totalRecovered)} tone="ok" />
          <Stat label="Net loss" value={formatINR(report.totalNetLoss)} tone="loss" />
          <Stat label="Pending credit notes" value={String(report.pendingCreditNotes)} />
        </div>
      )}

      <div className="card mb-4 p-3 grid grid-cols-4 gap-3">
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">From</span><input className="input h-9" type="date" value={q.from ?? ''} onChange={(e) => setField('from', e.target.value)} /></label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">To</span><input className="input h-9" type="date" value={q.to ?? ''} onChange={(e) => setField('to', e.target.value)} /></label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">Type</span>
          <select className="input h-9" value={q.type ?? ''} onChange={(e) => setField('type', e.target.value)}>
            <option value="">All</option>
            {GOODS_RETURN_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </select>
        </label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">Credit note</span>
          <select className="input h-9" value={q.creditNoteStatus ?? ''} onChange={(e) => setField('creditNoteStatus', e.target.value)}>
            <option value="">All</option>
            {CREDIT_NOTE_STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
      </div>

      <div className="card overflow-hidden">
        <table className="w-full border-collapse">
          <thead><tr>
            <th className="th">Date</th><th className="th">Type</th><th className="th">Product</th><th className="th">Batch</th>
            <th className="th text-right">Qty</th><th className="th">Supplier</th><th className="th text-right">Cost</th><th className="th">Credit note</th><th className="th"></th>
          </tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td className="td text-[var(--color-mute)] py-8 text-center" colSpan={9}>No returns recorded for this filter.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-[var(--color-canvas-soft)]">
                <td className="td text-[13px]">{fmtDate(r.createdAt)}</td>
                <td className="td text-[13px]">{TYPE_LABEL[r.type]}</td>
                <td className="td">{r.productNameSnapshot}</td>
                <td className="td font-mono text-[12px]">{r.batchNumber}</td>
                <td className="td text-right">{r.quantity}</td>
                <td className="td text-[13px]">{r.supplierName || '—'}</td>
                <td className="td text-right">{formatINR(r.costValue)}</td>
                <td className="td text-[13px]">
                  {r.creditNoteStatus === 'RECEIVED' && <span className="badge badge-ok">{r.creditNoteRef} · {r.creditNoteAmount != null ? formatINR(r.creditNoteAmount) : ''}</span>}
                  {r.creditNoteStatus === 'AWAITING' && <span className="badge badge-warn">Awaiting</span>}
                  {r.creditNoteStatus === 'NONE' && <span className="text-[var(--color-mute)]">—</span>}
                </td>
                <td className="td text-right">
                  {r.type === 'RETURN_TO_SUPPLIER' && (
                    <button className="btn btn-ghost h-7 px-2 text-[12px]" onClick={() => setCreditFor(r)}>{r.creditNoteStatus === 'RECEIVED' ? 'Edit CN' : 'Record CN'}</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <CreditNoteModal open={!!creditFor} entry={creditFor} onClose={() => setCreditFor(null)} onDone={() => { setCreditFor(null); load() }} />
    </Page>
  )
}
