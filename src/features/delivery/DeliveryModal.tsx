import { useEffect, useState } from 'react'
import type { CustomerDTO, InvoiceDTO, HomeDeliveryInput } from '@shared/dto'
import { Modal } from '../../components/ui/Modal'
import { SearchableSelect } from '../../components/ui/SearchableSelect'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'

interface Props {
  open: boolean
  onClose: () => void
  onDone: () => void
}

export function DeliveryModal({ open, onClose, onDone }: Props) {
  const toast = useToast()
  const [customers, setCustomers] = useState<CustomerDTO[]>([])
  const [invoices, setInvoices] = useState<InvoiceDTO[]>([])
  const [invoiceId, setInvoiceId] = useState('')
  const [customerId, setCustomerId] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [address, setAddress] = useState('')
  const [phone, setPhone] = useState('')
  const [deliveryPerson, setDeliveryPerson] = useState('')
  const [charge, setCharge] = useState(0)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setInvoiceId(''); setCustomerId(''); setCustomerName(''); setAddress(''); setPhone('')
    setDeliveryPerson(''); setCharge(0); setNotes('')
    Promise.all([call('customer:list', {}), call('invoice:list', {})])
      .then(([cs, ins]) => { setCustomers(cs); setInvoices(ins.filter((i) => i.status === 'ACTIVE')) })
      .catch((e) => toast.error(e instanceof Error ? e.message : 'Failed to load'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // Linking an invoice pre-fills the recipient + address from its customer.
  function pickInvoice(id: string) {
    setInvoiceId(id)
    const inv = invoices.find((i) => i.id === id)
    if (!inv) return
    const cust = customers.find((c) => c.id === inv.customerId)
    setCustomerId(inv.customerId)
    setCustomerName(inv.customerName)
    if (cust) { setAddress(cust.address); setPhone(cust.phone) }
  }

  function pickCustomer(id: string) {
    setCustomerId(id)
    const cust = customers.find((c) => c.id === id)
    if (cust) { setCustomerName(cust.name); setAddress(cust.address); setPhone(cust.phone) }
  }

  async function submit() {
    if (!customerName.trim()) { toast.error('Recipient name is required'); return }
    if (!address.trim()) { toast.error('Delivery address is required'); return }
    setBusy(true)
    try {
      const input: HomeDeliveryInput = {
        invoiceId: invoiceId || null,
        customerId: customerId || null,
        customerName, address, phone, deliveryPerson, charge, notes
      }
      await call('delivery:create', input)
      toast.success('Delivery created')
      onDone()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to create delivery')
    } finally { setBusy(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title="New home delivery" subtitle="Standalone or linked to an invoice" width={600}
      footer={<>
        <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn btn-primary" onClick={submit} disabled={busy}>{busy ? 'Saving…' : 'Create delivery'}</button>
      </>}>
      <div className="grid grid-cols-2 gap-4">
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Link invoice (optional)</span>
          <SearchableSelect value={invoiceId} onChange={pickInvoice} placeholder="No invoice — standalone" ariaLabel="Link invoice"
            options={[{ value: '', label: 'No invoice — standalone' }, ...invoices.map((i) => ({ value: i.id, label: i.invoiceNumber, hint: i.customerName }))]} />
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Customer (optional)</span>
          <SearchableSelect value={customerId} onChange={pickCustomer} placeholder="Free-text recipient" ariaLabel="Customer"
            options={[{ value: '', label: 'Free-text recipient' }, ...customers.map((c) => ({ value: c.id, label: c.name }))]} />
        </label>
        <label className="block col-span-2">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Recipient name</span>
          <input className="input" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
        </label>
        <label className="block col-span-2">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Delivery address</span>
          <input className="input" value={address} onChange={(e) => setAddress(e.target.value)} />
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Phone</span>
          <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Delivery person</span>
          <input className="input" value={deliveryPerson} onChange={(e) => setDeliveryPerson(e.target.value)} />
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Charge (₹)</span>
          <input className="input" type="number" min={0} step="0.01" value={charge} onChange={(e) => setCharge(Number(e.target.value))} />
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Notes</span>
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
      </div>
    </Modal>
  )
}
