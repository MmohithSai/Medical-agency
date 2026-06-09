import { useCallback, useEffect, useState } from 'react'
import type { HomeDeliveryDTO, HomeDeliveryQuery } from '@shared/dto'
import { DELIVERY_STATUS, type DeliveryStatus } from '@shared/enums'
import { formatINR } from '@shared/money'
import { call } from '../../lib/api'
import { exportRegister } from '../../lib/registerExport'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'
import { DeliveryModal } from './DeliveryModal'
import { DeliveryStatusModal } from './DeliveryStatusModal'

const fmtDate = (s: string) => new Date(s).toLocaleDateString('en-IN')
const STATUS_LABEL: Record<DeliveryStatus, string> = {
  PENDING: 'Pending', DISPATCHED: 'Dispatched', DELIVERED: 'Delivered', FAILED: 'Failed'
}
const STATUS_TONE: Record<DeliveryStatus, string> = {
  PENDING: 'var(--color-mute)', DISPATCHED: '#b45309', DELIVERED: '#15803d', FAILED: 'var(--color-error)'
}

export function DeliveriesPage() {
  const toast = useToast()
  const [rows, setRows] = useState<HomeDeliveryDTO[]>([])
  const [q, setQ] = useState<HomeDeliveryQuery>({})
  const [modalOpen, setModalOpen] = useState(false)
  const [statusTarget, setStatusTarget] = useState<{ d: HomeDeliveryDTO; t: 'DELIVERED' | 'FAILED' } | null>(null)

  const load = useCallback(async () => {
    try { setRows(await call('delivery:list', q)) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to load') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  useEffect(() => { const t = setTimeout(load, 160); return () => clearTimeout(t) }, [load])

  const setField = (k: keyof HomeDeliveryQuery, v: string) => setQ((p) => ({ ...p, [k]: v || undefined }))

  async function dispatch(d: HomeDeliveryDTO) {
    try { await call('delivery:setStatus', { id: d.id, status: 'DISPATCHED' }); toast.success('Marked dispatched'); load() }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Failed') }
  }

  async function openProof(path: string) {
    try { await call('attachment:open', { relativePath: path }) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Cannot open proof') }
  }

  async function doExport(format: 'pdf' | 'csv') {
    if (rows.length === 0) { toast.info('Nothing to export'); return }
    try {
      const { path } = await exportRegister({
        title: 'Home Delivery Register',
        subtitle: 'Deliveries — status, charge & proof',
        dateRange: q.from && q.to ? { from: q.from, to: q.to } : undefined,
        meta: [{ label: 'Deliveries', value: String(rows.length) }],
        columns: [
          { header: 'Created', value: (r) => fmtDate(r.createdAt) },
          { header: 'Recipient', value: (r) => r.customerName },
          { header: 'Address', value: (r) => r.address },
          { header: 'Invoice', value: (r) => r.invoiceNumber },
          { header: 'Person', value: (r) => r.deliveryPerson },
          { header: 'Charge', value: (r) => formatINR(r.charge), align: 'right' },
          { header: 'Status', value: (r) => STATUS_LABEL[r.status] },
          { header: 'Delivered', value: (r) => (r.deliveredAt ? fmtDate(r.deliveredAt) : '') },
          { header: 'Failed reason', value: (r) => r.failedReason }
        ],
        rows, format, fileBaseName: 'home-delivery'
      })
      toast.success(`Exported (${format.toUpperCase()})`); console.log(path)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Export failed') }
  }

  return (
    <Page title="Home Delivery" subtitle="Track deliveries from dispatch to doorstep" actions={
      <>
        <button className="btn btn-secondary" onClick={() => doExport('pdf')}>Export PDF</button>
        <button className="btn btn-secondary" onClick={() => doExport('csv')}>Export Excel</button>
        <button className="btn btn-primary" onClick={() => setModalOpen(true)}>New delivery</button>
      </>
    }>
      <div className="card mb-4 p-3 grid grid-cols-4 gap-3">
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">From</span><input className="input h-9" type="date" value={q.from ?? ''} onChange={(e) => setField('from', e.target.value)} /></label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">To</span><input className="input h-9" type="date" value={q.to ?? ''} onChange={(e) => setField('to', e.target.value)} /></label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">Status</span>
          <select className="input h-9" value={q.status ?? ''} onChange={(e) => setField('status', e.target.value)}>
            <option value="">All</option>
            {DELIVERY_STATUS.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">Search</span><input className="input h-9" value={q.search ?? ''} onChange={(e) => setField('search', e.target.value)} placeholder="name / address / invoice" /></label>
      </div>

      <div className="card overflow-hidden">
        <table className="w-full border-collapse">
          <thead><tr>
            <th className="th">Created</th><th className="th">Recipient</th><th className="th">Address</th>
            <th className="th">Invoice</th><th className="th text-right">Charge</th><th className="th">Status</th><th className="th"></th>
          </tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td className="td text-[var(--color-mute)] py-8 text-center" colSpan={7}>No deliveries for this filter.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-[var(--color-canvas-soft)] align-top">
                <td className="td text-[13px]">{fmtDate(r.createdAt)}</td>
                <td className="td">{r.customerName}{r.phone && <div className="text-[11px] text-[var(--color-mute)]">{r.phone}</div>}</td>
                <td className="td text-[13px] max-w-[220px]">{r.address}</td>
                <td className="td font-mono text-[12px]">{r.invoiceNumber || '—'}</td>
                <td className="td text-right">{formatINR(r.charge)}</td>
                <td className="td">
                  <span className="text-[12px] font-medium" style={{ color: STATUS_TONE[r.status] }}>{STATUS_LABEL[r.status]}</span>
                  {r.status === 'FAILED' && r.failedReason && <div className="text-[11px] text-[var(--color-mute)]">{r.failedReason}</div>}
                  {r.proofPath && <button className="block text-[11px] text-[var(--color-accent,#2563eb)] hover:underline" onClick={() => openProof(r.proofPath)}>View proof</button>}
                </td>
                <td className="td text-right whitespace-nowrap">
                  {r.status === 'PENDING' && <button className="text-[12px] text-[var(--color-mute)] hover:text-[var(--color-ink)] mr-2" onClick={() => dispatch(r)}>Dispatch</button>}
                  {(r.status === 'PENDING' || r.status === 'DISPATCHED') && <>
                    <button className="text-[12px] text-[#15803d] hover:underline mr-2" onClick={() => setStatusTarget({ d: r, t: 'DELIVERED' })}>Delivered</button>
                    <button className="text-[12px] text-[var(--color-error)] hover:underline" onClick={() => setStatusTarget({ d: r, t: 'FAILED' })}>Failed</button>
                  </>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <DeliveryModal open={modalOpen} onClose={() => setModalOpen(false)} onDone={() => { setModalOpen(false); load() }} />
      <DeliveryStatusModal open={!!statusTarget} delivery={statusTarget?.d ?? null} target={statusTarget?.t ?? 'DELIVERED'}
        onClose={() => setStatusTarget(null)} onDone={() => { setStatusTarget(null); load() }} />
    </Page>
  )
}
