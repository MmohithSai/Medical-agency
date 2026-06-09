import { useCallback, useEffect, useState } from 'react'
import type { ComplaintDTO, ComplaintQuery } from '@shared/dto'
import { COMPLAINT_TYPES, COMPLAINT_STATUS, type ComplaintStatus } from '@shared/enums'
import { call } from '../../lib/api'
import { exportRegister } from '../../lib/registerExport'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'
import { ComplaintModal, COMPLAINT_TYPE_LABEL } from './ComplaintModal'
import { ComplaintResolveModal } from './ComplaintResolveModal'

const fmtDate = (s: string) => new Date(s).toLocaleDateString('en-IN')
const STATUS_LABEL: Record<ComplaintStatus, string> = { OPEN: 'Open', IN_PROGRESS: 'In progress', RESOLVED: 'Resolved' }
const STATUS_TONE: Record<ComplaintStatus, string> = { OPEN: 'var(--color-error)', IN_PROGRESS: '#b45309', RESOLVED: '#15803d' }

export function ComplaintsPage() {
  const toast = useToast()
  const [rows, setRows] = useState<ComplaintDTO[]>([])
  const [q, setQ] = useState<ComplaintQuery>({})
  const [modalOpen, setModalOpen] = useState(false)
  const [resolving, setResolving] = useState<ComplaintDTO | null>(null)

  const load = useCallback(async () => {
    try { setRows(await call('complaint:list', q)) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to load') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  useEffect(() => { const t = setTimeout(load, 160); return () => clearTimeout(t) }, [load])

  const setField = (k: keyof ComplaintQuery, v: string) => setQ((p) => ({ ...p, [k]: v || undefined }))
  const openCount = rows.filter((r) => r.status !== 'RESOLVED').length

  async function doExport(format: 'pdf' | 'csv') {
    if (rows.length === 0) { toast.info('Nothing to export'); return }
    try {
      const { path } = await exportRegister({
        title: 'Complaint Register',
        subtitle: 'Customer complaints & resolutions',
        dateRange: q.from && q.to ? { from: q.from, to: q.to } : undefined,
        meta: [{ label: 'Total', value: String(rows.length) }, { label: 'Unresolved', value: String(openCount) }],
        columns: [
          { header: 'Date', value: (r) => fmtDate(r.createdAt) },
          { header: 'Type', value: (r) => COMPLAINT_TYPE_LABEL[r.type] },
          { header: 'Customer', value: (r) => r.customerName },
          { header: 'Invoice', value: (r) => r.invoiceNumber },
          { header: 'Description', value: (r) => r.description },
          { header: 'Status', value: (r) => STATUS_LABEL[r.status] },
          { header: 'Resolution', value: (r) => r.resolution },
          { header: 'Handled by', value: (r) => r.handledBy },
          { header: 'Resolved', value: (r) => (r.resolvedAt ? fmtDate(r.resolvedAt) : '') }
        ],
        rows, format, fileBaseName: 'complaint-register'
      })
      toast.success(`Exported (${format.toUpperCase()})`); console.log(path)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Export failed') }
  }

  return (
    <Page title="Complaints" subtitle="Log and resolve customer complaints" actions={
      <>
        <button className="btn btn-secondary" onClick={() => doExport('pdf')}>Export PDF</button>
        <button className="btn btn-secondary" onClick={() => doExport('csv')}>Export Excel</button>
        <button className="btn btn-primary" onClick={() => setModalOpen(true)}>Log complaint</button>
      </>
    }>
      <div className="card mb-4 p-3 grid grid-cols-4 gap-3">
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">Type</span>
          <select className="input h-9" value={q.type ?? ''} onChange={(e) => setField('type', e.target.value)}>
            <option value="">All</option>
            {COMPLAINT_TYPES.map((t) => <option key={t} value={t}>{COMPLAINT_TYPE_LABEL[t]}</option>)}
          </select>
        </label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">Status</span>
          <select className="input h-9" value={q.status ?? ''} onChange={(e) => setField('status', e.target.value)}>
            <option value="">All</option>
            {COMPLAINT_STATUS.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">From</span><input className="input h-9" type="date" value={q.from ?? ''} onChange={(e) => setField('from', e.target.value)} /></label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">Search</span><input className="input h-9" value={q.search ?? ''} onChange={(e) => setField('search', e.target.value)} placeholder="customer / text" /></label>
      </div>

      <div className="card overflow-hidden">
        <table className="w-full border-collapse">
          <thead><tr>
            <th className="th">Date</th><th className="th">Type</th><th className="th">Customer</th>
            <th className="th">Description</th><th className="th">Status</th><th className="th"></th>
          </tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td className="td text-[var(--color-mute)] py-8 text-center" colSpan={6}>No complaints for this filter.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-[var(--color-canvas-soft)] align-top">
                <td className="td text-[13px]">{fmtDate(r.createdAt)}</td>
                <td className="td text-[13px]">{COMPLAINT_TYPE_LABEL[r.type]}</td>
                <td className="td">{r.customerName || '—'}{r.invoiceNumber && <div className="text-[11px] text-[var(--color-mute)] font-mono">{r.invoiceNumber}</div>}</td>
                <td className="td text-[13px] max-w-[280px]">{r.description}{r.status === 'RESOLVED' && r.resolution && <div className="text-[11px] text-[#15803d] mt-1">↳ {r.resolution}</div>}</td>
                <td className="td"><span className="text-[12px] font-medium" style={{ color: STATUS_TONE[r.status] }}>{STATUS_LABEL[r.status]}</span></td>
                <td className="td text-right"><button className="text-[12px] text-[var(--color-mute)] hover:text-[var(--color-ink)]" onClick={() => setResolving(r)}>Update</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ComplaintModal open={modalOpen} onClose={() => setModalOpen(false)} onDone={() => { setModalOpen(false); load() }} />
      <ComplaintResolveModal open={!!resolving} complaint={resolving} onClose={() => setResolving(null)} onDone={() => { setResolving(null); load() }} />
    </Page>
  )
}
