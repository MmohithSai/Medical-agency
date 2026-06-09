import { useCallback, useEffect, useState } from 'react'
import type { SupplierDTO, SupplierInput } from '@shared/dto'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'
import { Icon } from '../../components/Icon'
import { Modal } from '../../components/ui/Modal'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'

const EMPTY: SupplierInput = { supplierName: '', contactPerson: '', phone: '', email: '', gstNumber: '', address: '' }

export function SuppliersPage() {
  const toast = useToast()
  const [rows, setRows] = useState<SupplierDTO[]>([])
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<SupplierDTO | null>(null)
  const [form, setForm] = useState<SupplierInput>(EMPTY)
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState<SupplierDTO | null>(null)

  const load = useCallback(async () => {
    try {
      setRows(await call('supplier:list', { search: search.trim() || undefined }))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to load')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])

  useEffect(() => {
    const t = setTimeout(load, 180)
    return () => clearTimeout(t)
  }, [load])

  const openAdd = () => { setEditing(null); setForm(EMPTY); setOpen(true) }
  const openEdit = (s: SupplierDTO) => {
    setEditing(s)
    setForm({ supplierName: s.supplierName, contactPerson: s.contactPerson, phone: s.phone, email: s.email, gstNumber: s.gstNumber, address: s.address })
    setOpen(true)
  }
  const set = <K extends keyof SupplierInput>(k: K, v: SupplierInput[K]) => setForm((f) => ({ ...f, [k]: v }))

  async function save() {
    if (!form.supplierName.trim()) { toast.error('Supplier name is required'); return }
    setBusy(true)
    try {
      if (editing) { await call('supplier:update', { id: editing.id, ...form }); toast.success('Supplier updated') }
      else { await call('supplier:create', form); toast.success('Supplier added') }
      setOpen(false); await load()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to save') }
    finally { setBusy(false) }
  }

  async function confirmDelete() {
    if (!deleting) return
    try {
      const r = await call('supplier:delete', { id: deleting.id })
      toast.success(r.deactivated ? 'Deactivated (has purchases)' : 'Supplier deleted')
      setDeleting(null); await load()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed') }
  }

  return (
    <Page title="Suppliers" subtitle={`${rows.length} suppliers`} actions={<button className="btn btn-primary" onClick={openAdd}><Icon name="plus" size={15} /> Add supplier</button>}>
      <div className="card mb-4 px-3 py-2 flex items-center gap-2" style={{ maxWidth: 360 }}>
        <span className="text-[var(--color-mute)]"><Icon name="search" size={15} /></span>
        <input className="flex-1 bg-transparent outline-none text-[14px]" placeholder="Search suppliers…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="card overflow-hidden">
        <table className="w-full border-collapse">
          <thead><tr><th className="th">Name</th><th className="th">Contact</th><th className="th">Phone</th><th className="th">GSTIN</th><th className="th"></th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td className="td text-[var(--color-mute)] py-8 text-center" colSpan={5}>No suppliers yet.</td></tr>}
            {rows.map((s) => (
              <tr key={s.id} className="hover:bg-[var(--color-canvas-soft)]">
                <td className="td"><span className="font-medium">{s.supplierName}</span>{!s.isActive && <span className="badge ml-2">Inactive</span>}</td>
                <td className="td text-[var(--color-body)]">{s.contactPerson || '—'}</td>
                <td className="td text-[var(--color-body)]">{s.phone || '—'}</td>
                <td className="td font-mono text-[12px]">{s.gstNumber || '—'}</td>
                <td className="td text-right whitespace-nowrap">
                  <button className="btn btn-ghost h-7 px-2 text-[13px]" onClick={() => openEdit(s)}>Edit</button>
                  <button className="btn btn-ghost h-7 px-2 text-[13px] text-[var(--color-error)]" onClick={() => setDeleting(s)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? 'Edit supplier' : 'Add supplier'} width={560}
        footer={<><button className="btn btn-secondary" onClick={() => setOpen(false)} disabled={busy}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></>}>
        <div className="grid grid-cols-2 gap-4">
          <label className="col-span-2"><span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Supplier name *</span><input className="input" value={form.supplierName} onChange={(e) => set('supplierName', e.target.value)} /></label>
          <label><span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Contact person</span><input className="input" value={form.contactPerson} onChange={(e) => set('contactPerson', e.target.value)} /></label>
          <label><span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Phone</span><input className="input" value={form.phone} onChange={(e) => set('phone', e.target.value)} /></label>
          <label><span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Email</span><input className="input" value={form.email} onChange={(e) => set('email', e.target.value)} /></label>
          <label><span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">GSTIN</span><input className="input" value={form.gstNumber} onChange={(e) => set('gstNumber', e.target.value)} /></label>
          <label className="col-span-2"><span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Address</span><textarea className="input" rows={2} value={form.address} onChange={(e) => set('address', e.target.value)} /></label>
        </div>
      </Modal>

      <ConfirmDialog open={!!deleting} title="Delete supplier?" message={deleting ? `Delete "${deleting.supplierName}"? If they have purchase history they'll be deactivated instead.` : ''} confirmLabel="Delete" danger onConfirm={confirmDelete} onCancel={() => setDeleting(null)} />
    </Page>
  )
}
