import { useCallback, useEffect, useState } from 'react'
import type { CustomerDTO, CustomerInput } from '@shared/dto'
import { CUSTOMER_TYPES } from '@shared/enums'
import { formatINR } from '@shared/money'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'
import { Icon } from '../../components/Icon'
import { Modal } from '../../components/ui/Modal'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'

const EMPTY: CustomerInput = { name: '', customerType: 'PHARMACY', phone: '', email: '', gstNumber: '', drugLicenseNumber: '', address: '', stateCode: '' }

export function CustomersPage() {
  const toast = useToast()
  const [rows, setRows] = useState<CustomerDTO[]>([])
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<CustomerDTO | null>(null)
  const [form, setForm] = useState<CustomerInput>(EMPTY)
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState<CustomerDTO | null>(null)

  const load = useCallback(async () => {
    try { setRows(await call('customer:list', { search: search.trim() || undefined })) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to load') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])

  useEffect(() => { const t = setTimeout(load, 180); return () => clearTimeout(t) }, [load])

  const openAdd = () => { setEditing(null); setForm(EMPTY); setOpen(true) }
  const openEdit = (c: CustomerDTO) => {
    setEditing(c)
    setForm({ name: c.name, customerType: c.customerType, phone: c.phone, email: c.email, gstNumber: c.gstNumber, drugLicenseNumber: c.drugLicenseNumber, address: c.address, stateCode: c.stateCode })
    setOpen(true)
  }
  const set = <K extends keyof CustomerInput>(k: K, v: CustomerInput[K]) => setForm((f) => ({ ...f, [k]: v }))

  async function save() {
    if (!form.name.trim()) { toast.error('Customer name is required'); return }
    setBusy(true)
    try {
      if (editing) { await call('customer:update', { id: editing.id, ...form }); toast.success('Customer updated') }
      else { await call('customer:create', form); toast.success('Customer added') }
      setOpen(false); await load()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to save') }
    finally { setBusy(false) }
  }

  async function confirmDelete() {
    if (!deleting) return
    try {
      const r = await call('customer:delete', { id: deleting.id })
      toast.success(r.deactivated ? 'Deactivated (has invoices)' : 'Customer deleted')
      setDeleting(null); await load()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed') }
  }

  return (
    <Page title="Customers" subtitle={`${rows.length} customers`} actions={<button className="btn btn-primary" onClick={openAdd}><Icon name="plus" size={15} /> Add customer</button>}>
      <div className="card mb-4 px-3 py-2 flex items-center gap-2" style={{ maxWidth: 360 }}>
        <span className="text-[var(--color-mute)]"><Icon name="search" size={15} /></span>
        <input className="flex-1 bg-transparent outline-none text-[14px]" placeholder="Search customers…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="card overflow-hidden">
        <table className="w-full border-collapse">
          <thead><tr><th className="th">Name</th><th className="th">Type</th><th className="th">Phone</th><th className="th">GSTIN</th><th className="th text-right">Outstanding</th><th className="th"></th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td className="td text-[var(--color-mute)] py-8 text-center" colSpan={6}>No customers yet.</td></tr>}
            {rows.map((c) => (
              <tr key={c.id} className="hover:bg-[var(--color-canvas-soft)]">
                <td className="td"><span className="font-medium">{c.name}</span>{!c.isActive && <span className="badge ml-2">Inactive</span>}</td>
                <td className="td"><span className="badge">{c.customerType}</span></td>
                <td className="td text-[var(--color-body)]">{c.phone || '—'}</td>
                <td className="td font-mono text-[12px]">{c.gstNumber || '—'}</td>
                <td className="td text-right">{formatINR(c.outstandingBalance)}</td>
                <td className="td text-right whitespace-nowrap">
                  <button className="btn btn-ghost h-7 px-2 text-[13px]" onClick={() => openEdit(c)}>Edit</button>
                  <button className="btn btn-ghost h-7 px-2 text-[13px] text-[var(--color-error)]" onClick={() => setDeleting(c)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? 'Edit customer' : 'Add customer'} width={600}
        footer={<><button className="btn btn-secondary" onClick={() => setOpen(false)} disabled={busy}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></>}>
        <div className="grid grid-cols-2 gap-4">
          <label><span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Name *</span><input className="input" value={form.name} onChange={(e) => set('name', e.target.value)} /></label>
          <label><span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Type</span>
            <select className="input" value={form.customerType} onChange={(e) => set('customerType', e.target.value as CustomerInput['customerType'])}>
              {CUSTOMER_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label><span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Phone</span><input className="input" value={form.phone} onChange={(e) => set('phone', e.target.value)} /></label>
          <label><span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Email</span><input className="input" value={form.email} onChange={(e) => set('email', e.target.value)} /></label>
          <label><span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">GSTIN</span><input className="input" value={form.gstNumber} onChange={(e) => set('gstNumber', e.target.value)} /></label>
          <label><span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">State code</span><input className="input" placeholder="e.g. 27" value={form.stateCode} onChange={(e) => set('stateCode', e.target.value)} /></label>
          <label><span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Drug licence no.</span><input className="input" value={form.drugLicenseNumber} onChange={(e) => set('drugLicenseNumber', e.target.value)} /></label>
          <label className="col-span-2"><span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Address</span><textarea className="input" rows={2} value={form.address} onChange={(e) => set('address', e.target.value)} /></label>
        </div>
      </Modal>

      <ConfirmDialog open={!!deleting} title="Delete customer?" message={deleting ? `Delete "${deleting.name}"? If they have invoices they'll be deactivated instead.` : ''} confirmLabel="Delete" danger onConfirm={confirmDelete} onCancel={() => setDeleting(null)} />
    </Page>
  )
}
