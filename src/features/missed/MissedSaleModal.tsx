import { useEffect, useState } from 'react'
import type { ProductDTO, CustomerDTO, MissedSaleInput } from '@shared/dto'
import { MISSED_SALE_REASONS, type MissedSaleReason } from '@shared/enums'
import { Modal } from '../../components/ui/Modal'
import { SearchableSelect } from '../../components/ui/SearchableSelect'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'

export const REASON_LABEL: Record<MissedSaleReason, string> = {
  OUT_OF_STOCK: 'Out of stock',
  NOT_STOCKED: 'Not stocked',
  EXPIRED: 'Only expired stock',
  OTHER: 'Other'
}

const todayStr = () => new Date().toISOString().slice(0, 10)

interface Props {
  open: boolean
  onClose: () => void
  onDone: () => void
}

export function MissedSaleModal({ open, onClose, onDone }: Props) {
  const toast = useToast()
  const [products, setProducts] = useState<ProductDTO[]>([])
  const [customers, setCustomers] = useState<CustomerDTO[]>([])
  const [date, setDate] = useState(todayStr())
  const [productText, setProductText] = useState('')
  const [strength, setStrength] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [productId, setProductId] = useState('')
  const [customerId, setCustomerId] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [reason, setReason] = useState<MissedSaleReason>('OUT_OF_STOCK')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setDate(todayStr()); setProductText(''); setStrength(''); setQuantity(1); setProductId('')
    setCustomerId(''); setCustomerName(''); setReason('OUT_OF_STOCK'); setNotes('')
    Promise.all([call('product:list', {}), call('customer:list', {})])
      .then(([ps, cs]) => { setProducts(ps); setCustomers(cs) })
      .catch((e) => toast.error(e instanceof Error ? e.message : 'Failed to load'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // Picking a catalogue product fills the free-text name (still editable).
  function pickProduct(id: string) {
    setProductId(id)
    const p = products.find((x) => x.id === id)
    if (p && !productText.trim()) setProductText(p.productName)
  }

  async function submit() {
    if (!productText.trim()) { toast.error('Product is required'); return }
    if (quantity <= 0) { toast.error('Quantity must be positive'); return }
    setBusy(true)
    try {
      const input: MissedSaleInput = {
        date, productText, strength, quantity,
        productId: productId || null,
        customerId: customerId || null, customerName, reason, notes
      }
      await call('missedSale:create', input)
      toast.success('Missed sale captured')
      onDone()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to capture') }
    finally { setBusy(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title="Capture missed sale" subtitle="Demand you couldn't fulfil — feeds purchase suggestions" width={600}
      footer={<>
        <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn btn-primary" onClick={submit} disabled={busy}>{busy ? 'Saving…' : 'Capture'}</button>
      </>}>
      <div className="grid grid-cols-2 gap-4">
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Date</span>
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Reason</span>
          <select className="input" value={reason} onChange={(e) => setReason(e.target.value as MissedSaleReason)}>
            {MISSED_SALE_REASONS.map((r) => <option key={r} value={r}>{REASON_LABEL[r]}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Product asked for</span>
          <input className="input" value={productText} onChange={(e) => setProductText(e.target.value)} placeholder="e.g. Azithromycin" />
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Strength</span>
          <input className="input" value={strength} onChange={(e) => setStrength(e.target.value)} placeholder="e.g. 500 mg" />
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Link catalogue product (optional)</span>
          <SearchableSelect value={productId} onChange={pickProduct} placeholder="Not in catalogue" ariaLabel="Catalogue product"
            options={[{ value: '', label: 'Not in catalogue' }, ...products.map((p) => ({ value: p.id, label: p.productName, hint: p.productCode }))]} />
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Quantity asked</span>
          <input className="input" type="number" min={1} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} />
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Customer (optional)</span>
          <SearchableSelect value={customerId} placeholder="Free-text / walk-in" ariaLabel="Customer"
            options={[{ value: '', label: 'Free-text / walk-in' }, ...customers.map((c) => ({ value: c.id, label: c.name }))]}
            onChange={(v) => { setCustomerId(v); const c = customers.find((x) => x.id === v); if (c) setCustomerName(c.name) }} />
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Customer name</span>
          <input className="input" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
        </label>
        <label className="block col-span-2">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Notes</span>
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
      </div>
    </Modal>
  )
}
