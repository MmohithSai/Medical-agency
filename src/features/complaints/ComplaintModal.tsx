import { useEffect, useState } from 'react'
import type { CustomerDTO, InvoiceDTO, ComplaintInput } from '@shared/dto'
import { COMPLAINT_TYPES, type ComplaintType } from '@shared/enums'
import { Modal } from '../../components/ui/Modal'
import { SearchableSelect } from '../../components/ui/SearchableSelect'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'

export const COMPLAINT_TYPE_LABEL: Record<ComplaintType, string> = {
  PRODUCT_QUALITY: 'Product quality',
  SERVICE: 'Service',
  BILLING: 'Billing',
  DELIVERY: 'Delivery',
  OTHER: 'Other'
}

interface Props {
  open: boolean
  onClose: () => void
  onDone: () => void
}

export function ComplaintModal({ open, onClose, onDone }: Props) {
  const toast = useToast()
  const [customers, setCustomers] = useState<CustomerDTO[]>([])
  const [invoices, setInvoices] = useState<InvoiceDTO[]>([])
  const [type, setType] = useState<ComplaintType>('PRODUCT_QUALITY')
  const [customerId, setCustomerId] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [invoiceId, setInvoiceId] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setType('PRODUCT_QUALITY'); setCustomerId(''); setCustomerName(''); setInvoiceId(''); setDescription('')
    Promise.all([call('customer:list', {}), call('invoice:list', {})])
      .then(([cs, ins]) => { setCustomers(cs); setInvoices(ins) })
      .catch((e) => toast.error(e instanceof Error ? e.message : 'Failed to load'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  async function submit() {
    if (!description.trim()) { toast.error('Describe the complaint'); return }
    setBusy(true)
    try {
      const input: ComplaintInput = {
        type,
        customerId: customerId || null,
        customerName,
        invoiceId: invoiceId || null,
        description
      }
      await call('complaint:create', input)
      toast.success('Complaint logged')
      onDone()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to log complaint') }
    finally { setBusy(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title="Log complaint" subtitle="Customer / invoice-linked issue" width={580}
      footer={<>
        <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn btn-primary" onClick={submit} disabled={busy}>{busy ? 'Saving…' : 'Log complaint'}</button>
      </>}>
      <div className="grid grid-cols-2 gap-4">
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Type</span>
          <select className="input" value={type} onChange={(e) => setType(e.target.value as ComplaintType)}>
            {COMPLAINT_TYPES.map((t) => <option key={t} value={t}>{COMPLAINT_TYPE_LABEL[t]}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Customer</span>
          <SearchableSelect value={customerId} placeholder="Free-text / none" ariaLabel="Customer"
            options={[{ value: '', label: 'Free-text / none' }, ...customers.map((c) => ({ value: c.id, label: c.name }))]}
            onChange={(v) => { setCustomerId(v); const c = customers.find((x) => x.id === v); if (c) setCustomerName(c.name) }} />
        </label>
        <label className="block col-span-2">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Customer name (if not in list)</span>
          <input className="input" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
        </label>
        <label className="block col-span-2">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Related invoice (optional)</span>
          <SearchableSelect value={invoiceId} onChange={setInvoiceId} placeholder="None" ariaLabel="Related invoice"
            options={[{ value: '', label: 'None' }, ...invoices.map((i) => ({ value: i.id, label: i.invoiceNumber, hint: i.customerName }))]} />
        </label>
        <label className="block col-span-2">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Description</span>
          <textarea className="input min-h-[80px]" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What went wrong…" />
        </label>
      </div>
    </Modal>
  )
}
