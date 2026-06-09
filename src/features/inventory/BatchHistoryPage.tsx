import { useCallback, useEffect, useState } from 'react'
import type { BatchHistoryRow, BatchTimeline, ProductDTO, BatchMovementType } from '@shared/dto'
import { call } from '../../lib/api'
import { exportRegister } from '../../lib/registerExport'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'
import { Icon } from '../../components/Icon'
import { Modal } from '../../components/ui/Modal'
import { SearchableSelect } from '../../components/ui/SearchableSelect'

const fmtDate = (s: string | null) => (s ? new Date(s).toLocaleDateString('en-IN') : '—')

const MOVE_LABEL: Record<BatchMovementType, string> = {
  PURCHASE: 'Purchase',
  SALE: 'Sale',
  SALE_CANCELLED: 'Sale cancelled',
  EXPIRY_RETURN: 'Expiry / return',
  DAMAGE_WRITEOFF: 'Damage write-off',
  PURCHASE_DELETED: 'Purchase deleted',
  ADJUSTMENT: 'Manual adjustment',
  RECONCILE: 'Reconcile'
}

export function BatchHistoryPage() {
  const toast = useToast()
  const [products, setProducts] = useState<ProductDTO[]>([])
  const [productId, setProductId] = useState('')
  const [search, setSearch] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [rows, setRows] = useState<BatchHistoryRow[]>([])
  const [timeline, setTimeline] = useState<BatchTimeline | null>(null)

  useEffect(() => {
    call('product:list', {}).then(setProducts).catch(() => {})
  }, [])

  const load = useCallback(async () => {
    try {
      setRows(await call('batch:history', {
        productId: productId || undefined,
        search: search.trim() || undefined,
        from: from ? new Date(from).toISOString() : undefined,
        to: to ? new Date(to + 'T23:59:59.999').toISOString() : undefined
      }))
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to load') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId, search, from, to])

  useEffect(() => { const t = setTimeout(load, 180); return () => clearTimeout(t) }, [load])

  async function openTimeline(batchId: string) {
    try { setTimeline(await call('batch:timeline', { batchId })) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to load timeline') }
  }

  async function doExport(format: 'pdf' | 'csv') {
    if (rows.length === 0) { toast.info('Nothing to export'); return }
    try {
      const { path } = await exportRegister({
        title: 'Batch History',
        subtitle: 'Inventory batch trace',
        meta: [{ label: 'Batches', value: String(rows.length) }],
        columns: [
          { header: 'Product', value: (r) => r.productName },
          { header: 'Code', value: (r) => r.productCode },
          { header: 'Batch', value: (r) => r.batchNumber },
          { header: 'Purchased', value: (r) => fmtDate(r.purchaseDate) },
          { header: 'Expiry', value: (r) => fmtDate(r.expiryDate) },
          { header: 'Initial', value: (r) => r.initialQuantity, align: 'right' },
          { header: 'Current', value: (r) => r.currentQuantity, align: 'right' },
          { header: 'Status', value: (r) => (r.expired ? 'Expired' : 'Active') }
        ],
        rows,
        format,
        fileBaseName: 'batch-history'
      })
      toast.success(`Batch history exported (${format.toUpperCase()})`)
      console.log(path)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Export failed') }
  }

  return (
    <Page title="Batch History" subtitle="Trace every batch's movements" actions={
      <>
        <button className="btn btn-secondary" onClick={() => doExport('pdf')}>Export PDF</button>
        <button className="btn btn-secondary" onClick={() => doExport('csv')}>Export Excel</button>
      </>
    }>
      <div className="card mb-4 p-3 grid grid-cols-4 gap-3">
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">Product</span>
          <SearchableSelect size="sm" value={productId} onChange={setProductId} placeholder="All products" ariaLabel="Product"
            options={[{ value: '', label: 'All products' }, ...products.map((p) => ({ value: p.id, label: p.productName }))]} />
        </label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">Search batch</span>
          <input className="input h-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Batch / product / code" />
        </label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">From</span>
          <input className="input h-9" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">To</span>
          <input className="input h-9" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>

      <div className="card overflow-hidden">
        <table className="w-full border-collapse">
          <thead><tr>
            <th className="th">Product</th><th className="th">Batch</th><th className="th">Purchased</th>
            <th className="th">Expiry</th><th className="th text-right">Initial</th><th className="th text-right">Current</th>
            <th className="th">Status</th><th className="th"></th>
          </tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td className="td text-[var(--color-mute)] py-8 text-center" colSpan={8}>No batches for this filter.</td></tr>}
            {rows.map((r) => (
              <tr key={r.batchId} className="hover:bg-[var(--color-canvas-soft)] cursor-pointer" onClick={() => openTimeline(r.batchId)}>
                <td className="td"><div className="font-medium">{r.productName}</div><div className="text-[11px] text-[var(--color-mute)] font-mono">{r.productCode}</div></td>
                <td className="td font-mono text-[12px]">{r.batchNumber}</td>
                <td className="td text-[13px]">{fmtDate(r.purchaseDate)}</td>
                <td className="td text-[13px]">{fmtDate(r.expiryDate)}</td>
                <td className="td text-right">{r.initialQuantity}</td>
                <td className="td text-right font-medium">{r.currentQuantity}</td>
                <td className="td"><span className={r.expired ? 'badge badge-error' : 'badge badge-ok'}>{r.expired ? 'Expired' : 'Active'}</span></td>
                <td className="td text-right"><span className="text-[var(--color-mute)]"><Icon name="history" size={15} /></span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal
        open={!!timeline}
        onClose={() => setTimeline(null)}
        title={timeline ? `Batch ${timeline.batch.batchNumber}` : ''}
        subtitle={timeline ? `${timeline.batch.productName} · current ${timeline.batch.currentQuantity} of ${timeline.batch.initialQuantity}` : ''}
        width={640}
        footer={<button className="btn btn-primary" onClick={() => setTimeline(null)}>Close</button>}
      >
        {timeline && (
          timeline.movements.length === 0
            ? <div className="text-[var(--color-mute)] text-[14px] py-4 text-center">No recorded movements for this batch.</div>
            : (
              <table className="w-full border-collapse">
                <thead><tr><th className="th">Date</th><th className="th">Movement</th><th className="th text-right">Qty</th><th className="th">Reference</th></tr></thead>
                <tbody>
                  {timeline.movements.map((m) => (
                    <tr key={m.id}>
                      <td className="td text-[13px]">{new Date(m.date).toLocaleString('en-IN')}</td>
                      <td className="td">{MOVE_LABEL[m.type]}</td>
                      <td className={`td text-right font-medium ${m.quantityDelta < 0 ? 'text-[var(--color-error)]' : ''}`}>{m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}</td>
                      <td className="td text-[12px] text-[var(--color-mute)]">{m.note || m.referenceType}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
        )}
      </Modal>
    </Page>
  )
}
