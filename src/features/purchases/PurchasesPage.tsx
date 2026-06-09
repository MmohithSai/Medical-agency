import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ProductDTO, PurchaseDTO, PurchaseInput, SupplierDTO } from '@shared/dto'
import { formatINR } from '@shared/money'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'
import { Icon } from '../../components/Icon'
import { Modal } from '../../components/ui/Modal'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'

interface Line { productId: string; batchNumber: string; quantity: number; purchasePrice: number; expiryDate: string; manufacturingDate: string }

const plusYearsISO = (y: number) => { const d = new Date(); d.setFullYear(d.getFullYear() + y); return d.toISOString().slice(0, 10) }

export function PurchasesPage() {
  const toast = useToast()
  const [rows, setRows] = useState<PurchaseDTO[]>([])
  const [suppliers, setSuppliers] = useState<SupplierDTO[]>([])
  const [products, setProducts] = useState<ProductDTO[]>([])
  const [open, setOpen] = useState(false)
  const [supplierId, setSupplierId] = useState('')
  const [refNo, setRefNo] = useState('')
  const [lines, setLines] = useState<Line[]>([])
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState<PurchaseDTO | null>(null)

  const load = useCallback(async () => {
    try {
      const [p, s, pr] = await Promise.all([call('purchase:list', undefined), call('supplier:list', undefined), call('product:list', { onlyActive: true })])
      setRows(p); setSuppliers(s); setProducts(pr)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to load') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { load() }, [load])

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])

  const openNew = () => {
    setSupplierId(suppliers[0]?.id ?? ''); setRefNo(''); setLines([]); setOpen(true)
  }
  const addLine = () => {
    const first = products[0]
    if (!first) { toast.error('Add a product first'); return }
    setLines((ls) => [...ls, { productId: first.id, batchNumber: '', quantity: 1, purchasePrice: first.purchasePrice, expiryDate: plusYearsISO(2), manufacturingDate: '' }])
  }
  const upd = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)))
  const rm = (i: number) => setLines((ls) => ls.filter((_, idx) => idx !== i))

  const total = useMemo(() => lines.reduce((s, l) => s + l.quantity * l.purchasePrice, 0), [lines])

  async function save() {
    if (!supplierId) { toast.error('Select a supplier'); return }
    if (lines.length === 0) { toast.error('Add at least one line'); return }
    if (lines.some((l) => !l.batchNumber.trim() || l.quantity <= 0 || !l.expiryDate)) { toast.error('Each line needs a batch number, quantity and expiry'); return }
    setBusy(true)
    try {
      const input: PurchaseInput = {
        supplierId, referenceNo: refNo,
        lineItems: lines.map((l) => ({ productId: l.productId, batchNumber: l.batchNumber.trim(), quantity: l.quantity, purchasePrice: l.purchasePrice, expiryDate: new Date(l.expiryDate).toISOString(), manufacturingDate: l.manufacturingDate ? new Date(l.manufacturingDate).toISOString() : null }))
      }
      await call('purchase:create', input)
      toast.success('Purchase saved — stock updated')
      setOpen(false); await load()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to save') }
    finally { setBusy(false) }
  }

  async function confirmDelete() {
    if (!deleting) return
    try { await call('purchase:delete', { id: deleting.id }); toast.success('Purchase reversed'); setDeleting(null); await load() }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to delete') }
  }

  return (
    <Page title="Purchases" subtitle={`${rows.length} purchases`} actions={<button className="btn btn-primary" onClick={openNew}><Icon name="plus" size={15} /> New purchase</button>}>
      <div className="card overflow-hidden">
        <table className="w-full border-collapse">
          <thead><tr><th className="th">Date</th><th className="th">Supplier</th><th className="th">Ref</th><th className="th text-right">Lines</th><th className="th text-right">Total</th><th className="th">Status</th><th className="th"></th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td className="td text-[var(--color-mute)] py-8 text-center" colSpan={7}>No purchases yet.</td></tr>}
            {rows.map((p) => (
              <tr key={p.id} className="hover:bg-[var(--color-canvas-soft)]">
                <td className="td text-[13px]">{new Date(p.date).toLocaleDateString('en-IN')}</td>
                <td className="td font-medium">{p.supplierName}</td>
                <td className="td text-[var(--color-body)]">{p.referenceNo || '—'}</td>
                <td className="td text-right">{p.lineItems.length}</td>
                <td className="td text-right font-medium">{formatINR(p.totalAmount)}</td>
                <td className="td"><span className={p.status === 'DELETED' ? 'badge badge-error' : 'badge badge-ok'}>{p.status}</span></td>
                <td className="td text-right">{p.status === 'ACTIVE' && <button className="btn btn-ghost h-7 px-2 text-[13px] text-[var(--color-error)]" onClick={() => setDeleting(p)}>Delete</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="New purchase" subtitle="Adds stock to batches and writes audit entries" width={860}
        footer={<><div className="mr-auto text-[14px] font-medium">Total: {formatINR(total)}</div><button className="btn btn-secondary" onClick={() => setOpen(false)} disabled={busy}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save purchase'}</button></>}>
        <div className="grid grid-cols-2 gap-4 mb-4">
          <label><span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Supplier *</span>
            <select className="input" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">Select…</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.supplierName}</option>)}
            </select>
          </label>
          <label><span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Reference / bill no.</span><input className="input" value={refNo} onChange={(e) => setRefNo(e.target.value)} /></label>
        </div>
        <div className="flex items-center justify-between mb-2">
          <div className="eyebrow">Line items</div>
          <button className="btn btn-secondary h-8" onClick={addLine}><Icon name="plus" size={14} /> Add line</button>
        </div>
        <table className="w-full border-collapse">
          <thead><tr><th className="th">Product</th><th className="th">Batch *</th><th className="th text-right">Qty</th><th className="th text-right">Cost ₹</th><th className="th">Expiry *</th><th className="th">Mfg</th><th className="th"></th></tr></thead>
          <tbody>
            {lines.length === 0 && <tr><td className="td text-[var(--color-mute)] py-6 text-center" colSpan={7}>No lines. Click “Add line”.</td></tr>}
            {lines.map((l, i) => (
              <tr key={i}>
                <td className="td"><select className="input h-9" value={l.productId} onChange={(e) => { const np = productById.get(e.target.value); upd(i, { productId: e.target.value, purchasePrice: np?.purchasePrice ?? l.purchasePrice }) }}>{products.map((p) => <option key={p.id} value={p.id}>{p.productName}</option>)}</select></td>
                <td className="td"><input className="input h-9 w-28" value={l.batchNumber} onChange={(e) => upd(i, { batchNumber: e.target.value })} /></td>
                <td className="td text-right"><input className="input h-9 w-16 text-right" type="number" min={1} value={l.quantity} onChange={(e) => upd(i, { quantity: Number(e.target.value) })} /></td>
                <td className="td text-right"><input className="input h-9 w-20 text-right" type="number" min={0} step="0.01" value={l.purchasePrice} onChange={(e) => upd(i, { purchasePrice: Number(e.target.value) })} /></td>
                <td className="td"><input className="input h-9 w-36" type="date" value={l.expiryDate} onChange={(e) => upd(i, { expiryDate: e.target.value })} /></td>
                <td className="td"><input className="input h-9 w-36" type="date" value={l.manufacturingDate} onChange={(e) => upd(i, { manufacturingDate: e.target.value })} /></td>
                <td className="td text-right"><button className="btn btn-ghost h-7 px-2 text-[var(--color-error)]" onClick={() => rm(i)}>✕</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Modal>

      <ConfirmDialog open={!!deleting} title="Delete purchase?" message={deleting ? `Reverse this purchase from ${deleting.supplierName}? Batch additions will be undone. Blocked if any of that stock has already been sold.` : ''} confirmLabel="Delete" danger onConfirm={confirmDelete} onCancel={() => setDeleting(null)} />
    </Page>
  )
}
