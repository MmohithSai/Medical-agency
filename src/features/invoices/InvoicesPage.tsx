import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { InvoiceDTO } from '@shared/dto'
import { formatINR, amountInWords } from '@shared/money'
import { call } from '../../lib/api'
import { exportRegister } from '../../lib/registerExport'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'
import { Icon } from '../../components/Icon'
import { Modal } from '../../components/ui/Modal'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { useAuth } from '../auth/AuthProvider'

export function InvoicesPage() {
  const toast = useToast()
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const [params, setParams] = useSearchParams()
  const [rows, setRows] = useState<InvoiceDTO[]>([])
  const [search, setSearch] = useState('')
  const [view, setView] = useState<InvoiceDTO | null>(null)
  const [cancelling, setCancelling] = useState<InvoiceDTO | null>(null)
  const [cancelBusy, setCancelBusy] = useState(false)

  const load = useCallback(async () => {
    try { setRows(await call('invoice:list', { search: search.trim() || undefined })) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to load') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])

  useEffect(() => { const t = setTimeout(load, 180); return () => clearTimeout(t) }, [load])

  // Auto-open an invoice when navigated to with ?focus=<id>
  useEffect(() => {
    const focus = params.get('focus')
    if (focus) {
      call('invoice:get', { id: focus }).then(setView).catch(() => {})
      params.delete('focus'); setParams(params, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function reprint(id: string) {
    try { const { path } = await call('invoice:pdf', { id }); toast.success('PDF generated'); console.log(path) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'PDF failed') }
  }

  async function exportRegisterFile(format: 'pdf' | 'csv') {
    if (rows.length === 0) { toast.info('No invoices to export'); return }
    try {
      const { path } = await exportRegister({
        title: 'Sales Register',
        subtitle: search.trim() ? `Filtered: "${search.trim()}"` : 'All invoices',
        meta: [{ label: 'Invoices', value: String(rows.length) }],
        columns: [
          { header: 'Invoice', value: (r) => r.invoiceNumber },
          { header: 'Date', value: (r) => new Date(r.date).toLocaleDateString('en-IN') },
          { header: 'Customer', value: (r) => r.customerName },
          { header: 'Taxable', value: (r) => formatINR(r.taxableTotal), align: 'right' },
          { header: 'Tax', value: (r) => formatINR(r.taxTotal), align: 'right' },
          { header: 'Grand total', value: (r) => formatINR(r.grandTotal), align: 'right' },
          { header: 'Paid', value: (r) => formatINR(r.amountReceived), align: 'right' },
          { header: 'Mode', value: (r) => r.paymentMode },
          { header: 'Status', value: (r) => r.status }
        ],
        rows,
        format,
        fileBaseName: 'sales-register'
      })
      toast.success(`Sales register exported (${format.toUpperCase()})`)
      console.log(path)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Export failed') }
  }

  async function confirmCancel() {
    if (!cancelling) return
    setCancelBusy(true)
    try {
      await call('invoice:cancel', { id: cancelling.id })
      toast.success('Invoice cancelled — stock restored')
      setCancelling(null); setView(null); await load()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to cancel') }
    finally { setCancelBusy(false) }
  }

  return (
    <Page title="Invoices" subtitle={`${rows.length} invoices`} actions={
      <>
        <button className="btn btn-secondary" onClick={() => exportRegisterFile('pdf')}>Export PDF</button>
        <button className="btn btn-secondary" onClick={() => exportRegisterFile('csv')}>Export Excel</button>
      </>
    }>
      <div className="card mb-4 px-3 py-2 flex items-center gap-2" style={{ maxWidth: 360 }}>
        <span className="text-[var(--color-mute)]"><Icon name="search" size={15} /></span>
        <input className="flex-1 bg-transparent outline-none text-[14px]" placeholder="Search by number or customer…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="card overflow-hidden">
        <table className="w-full border-collapse">
          <thead><tr><th className="th">Invoice</th><th className="th">Date</th><th className="th">Customer</th><th className="th text-right">Tax</th><th className="th text-right">Grand total</th><th className="th">Status</th><th className="th"></th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td className="td text-[var(--color-mute)] py-8 text-center" colSpan={7}>No invoices yet.</td></tr>}
            {rows.map((inv) => (
              <tr key={inv.id} className="hover:bg-[var(--color-canvas-soft)] cursor-pointer" onClick={() => setView(inv)}>
                <td className="td font-mono text-[12px] font-medium">{inv.invoiceNumber}</td>
                <td className="td text-[13px]">{new Date(inv.date).toLocaleDateString('en-IN')}</td>
                <td className="td">{inv.customerName}</td>
                <td className="td text-right text-[var(--color-body)]">{formatINR(inv.taxTotal)}</td>
                <td className="td text-right font-medium">{formatINR(inv.grandTotal)}</td>
                <td className="td"><span className={inv.status === 'CANCELLED' ? 'badge badge-error' : 'badge badge-ok'}>{inv.status}</span></td>
                <td className="td text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                  <button className="btn btn-ghost h-7 px-2 text-[13px]" onClick={() => reprint(inv.id)}>PDF</button>
                  {isAdmin && inv.status === 'ACTIVE' && <button className="btn btn-ghost h-7 px-2 text-[13px] text-[var(--color-error)]" onClick={() => setCancelling(inv)}>Cancel</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={!!view} onClose={() => setView(null)} title={view?.invoiceNumber ?? ''} subtitle={view ? `${view.customerName} · ${new Date(view.date).toLocaleDateString('en-IN')}` : ''} width={760}
        footer={view ? <>
          <button className="btn btn-secondary" onClick={() => reprint(view.id)}>Download PDF</button>
          {isAdmin && view.status === 'ACTIVE' && <button className="btn btn-danger" onClick={() => setCancelling(view)}>Cancel invoice</button>}
          <button className="btn btn-primary" onClick={() => setView(null)}>Close</button>
        </> : null}>
        {view && (
          <div>
            {view.status === 'CANCELLED' && <div className="badge badge-error mb-3">This invoice is cancelled — stock was restored.</div>}
            <table className="w-full border-collapse mb-4">
              <thead><tr><th className="th">Product</th><th className="th">Batch</th><th className="th">Exp</th><th className="th text-right">Qty</th><th className="th text-right">Rate</th><th className="th text-right">GST</th><th className="th text-right">Total</th></tr></thead>
              <tbody>
                {view.lineItems.map((li) => (
                  <tr key={li.id}>
                    <td className="td">{li.productName}</td>
                    <td className="td font-mono text-[12px]">{li.batchNumber}</td>
                    <td className="td text-[12px]">{new Date(li.expiryDate).toLocaleDateString('en-IN')}</td>
                    <td className="td text-right">{li.quantity}</td>
                    <td className="td text-right">{formatINR(li.sellingPrice)}</td>
                    <td className="td text-right text-[13px]">{li.gstRatePercent}%</td>
                    <td className="td text-right">{formatINR(li.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-end">
              <div className="w-[300px] space-y-1 text-[14px]">
                <Row label="Taxable" value={formatINR(view.taxableTotal)} />
                {view.isInterState ? <Row label="IGST" value={formatINR(view.igstTotal)} /> : <><Row label="CGST" value={formatINR(view.cgstTotal)} /><Row label="SGST" value={formatINR(view.sgstTotal)} /></>}
                <Row label="Round off" value={formatINR(view.roundOff)} />
                <div className="border-t pt-1 flex justify-between font-semibold text-[16px]" style={{ borderColor: 'var(--color-hairline)' }}><span>Grand total</span><span>{formatINR(view.grandTotal)}</span></div>
                <div className="text-[11px] text-[var(--color-mute)]">{amountInWords(view.grandTotal)}</div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog open={!!cancelling} title="Cancel invoice?" message={cancelling ? `Cancel ${cancelling.invoiceNumber}? The sold stock will be restored to its batches. The invoice is kept (marked CANCELLED), not deleted.` : ''} confirmLabel="Cancel invoice" danger busy={cancelBusy} onConfirm={confirmCancel} onCancel={() => setCancelling(null)} />
    </Page>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between"><span className="text-[var(--color-body)]">{label}</span><span>{value}</span></div>
}
