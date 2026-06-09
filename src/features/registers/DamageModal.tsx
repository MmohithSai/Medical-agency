import { useEffect, useState } from 'react'
import type { ProductDTO, BatchDTO, DamageEntryInput } from '@shared/dto'
import { DAMAGE_REASONS, type DamageReason } from '@shared/enums'
import { Modal } from '../../components/ui/Modal'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { formatINR } from '@shared/money'

const REASON_LABEL: Record<DamageReason, string> = {
  BROKEN: 'Broken / leaked',
  STRIP_CUT: 'Cut strip / part-pack',
  TEMP_EXCURSION: 'Temperature excursion',
  OTHER: 'Other'
}

const fmtDate = (s: string) => new Date(s).toLocaleDateString('en-IN')

interface Props {
  open: boolean
  /** Optional preset batch (e.g. from a fridge cold-chain quick-link). */
  presetBatch?: BatchDTO | null
  presetReason?: DamageReason
  presetNotes?: string
  onClose: () => void
  onDone: () => void
}

export function DamageModal({ open, presetBatch, presetReason, presetNotes, onClose, onDone }: Props) {
  const toast = useToast()
  const [products, setProducts] = useState<ProductDTO[]>([])
  const [batches, setBatches] = useState<BatchDTO[]>([])
  const [productId, setProductId] = useState('')
  const [batchId, setBatchId] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [reason, setReason] = useState<DamageReason>('BROKEN')
  const [notes, setNotes] = useState('')
  const [photoPath, setPhotoPath] = useState('')
  const [attaching, setAttaching] = useState(false)
  const [busy, setBusy] = useState(false)

  // Load product catalogue once the modal opens.
  useEffect(() => {
    if (!open) return
    setReason(presetReason ?? 'BROKEN'); setNotes(presetNotes ?? ''); setPhotoPath(''); setQuantity(1)
    if (presetBatch) {
      setProductId(presetBatch.productId); setBatchId(presetBatch.id); setBatches([presetBatch]); setQuantity(presetBatch.quantity)
    } else {
      setProductId(''); setBatchId(''); setBatches([])
    }
    call('product:list', { onlyActive: true })
      .then(setProducts)
      .catch((e) => toast.error(e instanceof Error ? e.message : 'Failed to load products'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, presetBatch])

  // Load in-stock batches for the chosen product (unless a batch was preset).
  useEffect(() => {
    if (!open || !productId || presetBatch) return
    call('batch:listByProduct', { productId })
      .then((rows) => { setBatches(rows.filter((b) => b.quantity > 0)); setBatchId(''); setQuantity(1) })
      .catch((e) => toast.error(e instanceof Error ? e.message : 'Failed to load batches'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, productId, presetBatch])

  const batch = batches.find((b) => b.id === batchId) ?? null
  const maxQty = batch?.quantity ?? 0
  const valueOut = batch ? formatINR(Math.min(Math.max(quantity, 0), maxQty) * batch.purchasePrice) : formatINR(0)

  async function attach() {
    setAttaching(true)
    try {
      const res = await call('attachment:pick', { category: 'damage' })
      if (res) { setPhotoPath(res.relativePath); toast.success('Photo attached') }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Attach failed')
    } finally { setAttaching(false) }
  }

  async function submit() {
    if (!batch) { toast.error('Select a product and batch'); return }
    if (quantity <= 0 || quantity > maxQty) { toast.error(`Quantity must be between 1 and ${maxQty}`); return }
    setBusy(true)
    try {
      const input: DamageEntryInput = { batchId: batch.id, quantity, reason, notes, photoPath }
      await call('damage:create', input)
      toast.success('Damage recorded — stock written off and audited')
      onDone()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to record')
    } finally { setBusy(false) }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record damaged stock"
      subtitle="Writes off the quantity from the batch (DAMAGE_WRITEOFF) — append-only"
      width={580}
      footer={<>
        <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn btn-danger" onClick={submit} disabled={busy || !batch}>{busy ? 'Recording…' : 'Write off stock'}</button>
      </>}
    >
      <div className="grid grid-cols-2 gap-4">
        <label className="block col-span-2">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Product</span>
          <select className="input" value={productId} onChange={(e) => setProductId(e.target.value)} disabled={!!presetBatch}>
            <option value="">Select product…</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.productName} · {p.productCode}</option>)}
          </select>
        </label>
        <label className="block col-span-2">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Batch</span>
          <select className="input" value={batchId} onChange={(e) => { setBatchId(e.target.value); setQuantity(1) }} disabled={!!presetBatch || !productId}>
            <option value="">{productId ? 'Select batch…' : 'Choose a product first'}</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.batchNumber} · exp {fmtDate(b.expiryDate)} · {b.quantity} in stock</option>)}
          </select>
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Reason</span>
          <select className="input" value={reason} onChange={(e) => setReason(e.target.value as DamageReason)}>
            {DAMAGE_REASONS.map((r) => <option key={r} value={r}>{REASON_LABEL[r]}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Quantity{batch ? ` (max ${maxQty})` : ''}</span>
          <input className="input" type="number" min={1} max={maxQty || undefined} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} disabled={!batch} />
        </label>
        <label className="block col-span-2">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Notes</span>
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What happened / where the damage was found…" />
        </label>
        <div className="col-span-2 flex items-center gap-3">
          <button className="btn btn-secondary h-9" onClick={attach} disabled={attaching}>{attaching ? 'Attaching…' : photoPath ? 'Replace photo' : 'Attach photo'}</button>
          {photoPath && <span className="text-[12px] text-[var(--color-mute)]">Photo attached ✓</span>}
        </div>
      </div>
      <div className="mt-3 text-[13px] text-[var(--color-mute)]">
        Stock value written off: <span className="font-medium text-[var(--color-body)]">{valueOut}</span>
      </div>
    </Modal>
  )
}
