import { useEffect, useState } from 'react'
import type { BatchDTO, SupplierDTO, GoodsReturnInput } from '@shared/dto'
import { GOODS_RETURN_TYPES, type GoodsReturnType } from '@shared/enums'
import { Modal } from '../../components/ui/Modal'
import { SearchableSelect } from '../../components/ui/SearchableSelect'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { formatINR } from '@shared/money'

const TYPE_LABEL: Record<GoodsReturnType, string> = {
  RETURN_TO_SUPPLIER: 'Return to supplier',
  DESTROYED: 'Destroyed',
  WRITE_OFF: 'Write-off'
}

interface Props {
  open: boolean
  batch: BatchDTO | null
  suppliers: SupplierDTO[]
  onClose: () => void
  onDone: () => void
}

export function GoodsReturnModal({ open, batch, suppliers, onClose, onDone }: Props) {
  const toast = useToast()
  const [type, setType] = useState<GoodsReturnType>('RETURN_TO_SUPPLIER')
  const [quantity, setQuantity] = useState(1)
  const [supplierId, setSupplierId] = useState('')
  const [reason, setReason] = useState('')
  const [actionTaken, setActionTaken] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open && batch) {
      setType('RETURN_TO_SUPPLIER'); setQuantity(batch.quantity); setSupplierId(''); setReason(''); setActionTaken('')
    }
  }, [open, batch])

  if (!batch) return null

  const maxQty = batch.quantity
  const costEach = batch.purchasePrice
  const valueOut = formatINR(Math.min(Math.max(quantity, 0), maxQty) * costEach)

  async function submit() {
    if (quantity <= 0 || quantity > maxQty) { toast.error(`Quantity must be between 1 and ${maxQty}`); return }
    if (type === 'RETURN_TO_SUPPLIER' && !supplierId) { toast.error('Select the supplier to return to'); return }
    setBusy(true)
    try {
      const input: GoodsReturnInput = {
        type, batchId: batch!.id, quantity,
        supplierId: type === 'RETURN_TO_SUPPLIER' ? supplierId : null,
        reason, actionTaken
      }
      await call('goodsReturn:create', input)
      toast.success('Recorded — stock removed and audited')
      onDone()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to record')
    } finally { setBusy(false) }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Remove expired / damaged stock"
      subtitle={`${batch.productName ?? ''} · batch ${batch.batchNumber} · ${maxQty} in stock`}
      width={560}
      footer={<>
        <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn btn-danger" onClick={submit} disabled={busy}>{busy ? 'Recording…' : 'Remove stock'}</button>
      </>}
    >
      <div className="grid grid-cols-2 gap-4">
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Disposition</span>
          <select className="input" value={type} onChange={(e) => setType(e.target.value as GoodsReturnType)}>
            {GOODS_RETURN_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Quantity (max {maxQty})</span>
          <input className="input" type="number" min={1} max={maxQty} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} />
        </label>
        {type === 'RETURN_TO_SUPPLIER' && (
          <label className="block col-span-2">
            <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Supplier</span>
            <SearchableSelect value={supplierId} onChange={setSupplierId} placeholder="Select supplier…" ariaLabel="Supplier"
              options={suppliers.map((s) => ({ value: s.id, label: s.supplierName }))} />
          </label>
        )}
        <label className="block col-span-2">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Reason</span>
          <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Expired / near-expiry / damaged…" />
        </label>
        <label className="block col-span-2">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Action taken</span>
          <input className="input" value={actionTaken} onChange={(e) => setActionTaken(e.target.value)} placeholder="Sent to supplier / destroyed on-site…" />
        </label>
      </div>
      <div className="mt-3 text-[13px] text-[var(--color-mute)]">
        Stock value removed: <span className="font-medium text-[var(--color-body)]">{valueOut}</span>
        {type === 'RETURN_TO_SUPPLIER' && <span> · a credit note can be recorded later in the register.</span>}
      </div>
    </Modal>
  )
}
