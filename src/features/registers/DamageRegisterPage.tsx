import { useCallback, useEffect, useState } from 'react'
import type { DamageEntryDTO, DamageQuery, DamageReport } from '@shared/dto'
import { DAMAGE_REASONS, type DamageReason } from '@shared/enums'
import { formatINR } from '@shared/money'
import { call } from '../../lib/api'
import { exportRegister } from '../../lib/registerExport'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'
import { DamageModal } from './DamageModal'

const fmtDate = (s: string) => new Date(s).toLocaleDateString('en-IN')
const REASON_LABEL: Record<DamageReason, string> = {
  BROKEN: 'Broken / leaked',
  STRIP_CUT: 'Cut strip / part-pack',
  TEMP_EXCURSION: 'Temperature excursion',
  OTHER: 'Other'
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'loss' }) {
  return (
    <div className="card p-4">
      <div className="eyebrow mb-1">{label}</div>
      <div className={`text-[20px] font-semibold ${tone === 'loss' ? 'text-[var(--color-error)]' : ''}`}>{value}</div>
    </div>
  )
}

export function DamageRegisterPage() {
  const toast = useToast()
  const [rows, setRows] = useState<DamageEntryDTO[]>([])
  const [report, setReport] = useState<DamageReport | null>(null)
  const [q, setQ] = useState<DamageQuery>({})
  const [modalOpen, setModalOpen] = useState(false)

  const load = useCallback(async () => {
    try {
      const [list, rep] = await Promise.all([
        call('damage:list', q),
        call('damage:report', q.from && q.to ? { from: q.from, to: q.to } : undefined)
      ])
      setRows(list); setReport(rep)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to load') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  useEffect(() => { const t = setTimeout(load, 160); return () => clearTimeout(t) }, [load])

  const setField = (k: keyof DamageQuery, v: string) => setQ((p) => ({ ...p, [k]: v || undefined }))

  async function doExport(format: 'pdf' | 'csv') {
    if (rows.length === 0) { toast.info('Nothing to export'); return }
    try {
      const { path } = await exportRegister({
        title: 'Damage Register',
        subtitle: 'Breakage, part-packs & cold-chain write-offs — shrinkage record',
        dateRange: q.from && q.to ? { from: q.from, to: q.to } : undefined,
        meta: report ? [
          { label: 'Entries', value: String(report.totalEntries) },
          { label: 'Units written off', value: String(report.totalUnitsLost) },
          { label: 'Shrinkage value', value: formatINR(report.totalShrinkageValue) }
        ] : undefined,
        columns: [
          { header: 'Date', value: (r) => fmtDate(r.createdAt) },
          { header: 'Product', value: (r) => r.productNameSnapshot },
          { header: 'Batch', value: (r) => r.batchNumber },
          { header: 'Expiry', value: (r) => fmtDate(r.expirySnapshot) },
          { header: 'Reason', value: (r) => REASON_LABEL[r.reason] },
          { header: 'Qty', value: (r) => r.quantity, align: 'right' },
          { header: 'Shrinkage value', value: (r) => formatINR(r.costValue), align: 'right' },
          { header: 'Notes', value: (r) => r.notes }
        ],
        rows,
        format,
        fileBaseName: 'damage-register'
      })
      toast.success(`Register exported (${format.toUpperCase()})`)
      console.log(path)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Export failed') }
  }

  return (
    <Page title="Damage Register" subtitle="Breakage, part-packs & cold-chain write-offs · append-only" actions={
      <>
        <button className="btn btn-secondary" onClick={() => doExport('pdf')}>Export PDF</button>
        <button className="btn btn-secondary" onClick={() => doExport('csv')}>Export Excel</button>
        <button className="btn btn-primary" onClick={() => setModalOpen(true)}>Record damage</button>
      </>
    }>
      {report && (
        <div className="grid grid-cols-3 gap-3 mb-4">
          <Stat label="Entries" value={String(report.totalEntries)} />
          <Stat label="Units written off" value={String(report.totalUnitsLost)} />
          <Stat label="Shrinkage value" value={formatINR(report.totalShrinkageValue)} tone="loss" />
        </div>
      )}

      <div className="card mb-4 p-3 grid grid-cols-3 gap-3">
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">From</span><input className="input h-9" type="date" value={q.from ?? ''} onChange={(e) => setField('from', e.target.value)} /></label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">To</span><input className="input h-9" type="date" value={q.to ?? ''} onChange={(e) => setField('to', e.target.value)} /></label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">Reason</span>
          <select className="input h-9" value={q.reason ?? ''} onChange={(e) => setField('reason', e.target.value)}>
            <option value="">All</option>
            {DAMAGE_REASONS.map((r) => <option key={r} value={r}>{REASON_LABEL[r]}</option>)}
          </select>
        </label>
      </div>

      <div className="card overflow-hidden">
        <table className="w-full border-collapse">
          <thead><tr>
            <th className="th">Date</th><th className="th">Product</th><th className="th">Batch</th><th className="th">Expiry</th>
            <th className="th">Reason</th><th className="th text-right">Qty</th><th className="th text-right">Value</th><th className="th">Notes</th>
          </tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td className="td text-[var(--color-mute)] py-8 text-center" colSpan={8}>No damage recorded for this filter.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-[var(--color-canvas-soft)]">
                <td className="td text-[13px]">{fmtDate(r.createdAt)}</td>
                <td className="td">{r.productNameSnapshot}</td>
                <td className="td font-mono text-[12px]">{r.batchNumber}</td>
                <td className="td text-[13px]">{fmtDate(r.expirySnapshot)}</td>
                <td className="td text-[13px]">{REASON_LABEL[r.reason]}</td>
                <td className="td text-right">{r.quantity}</td>
                <td className="td text-right">{formatINR(r.costValue)}</td>
                <td className="td text-[13px] text-[var(--color-mute)]">{r.notes || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-[var(--color-mute)] mt-3">Append-only shrinkage record. Each entry deducts the batch and writes a DAMAGE_WRITEOFF audit row in one transaction.</p>

      <DamageModal open={modalOpen} onClose={() => setModalOpen(false)} onDone={() => { setModalOpen(false); load() }} />
    </Page>
  )
}
