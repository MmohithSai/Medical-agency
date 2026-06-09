import { useEffect, useState } from 'react'
import type { ProductDTO, ProductInput } from '@shared/dto'
import { UNIT_TYPES, GST_RATES } from '@shared/enums'
import { Modal } from '../../components/ui/Modal'

interface Props {
  open: boolean
  initial?: ProductDTO | null
  categories: string[]
  onClose: () => void
  onSubmit: (input: ProductInput) => Promise<void>
}

const EMPTY: ProductInput = {
  productCode: '',
  productName: '',
  genericName: '',
  brandName: '',
  category: '',
  hsnCode: '',
  gstRatePercent: 12,
  unitType: 'STRIP',
  purchasePrice: 0,
  sellingPrice: 0,
  mrp: 0,
  minimumStockLevel: 10,
  notes: '',
  isScheduleH: false,
  isScheduleH1: false,
  isScheduleX: false,
  requiresColdChain: false,
  storageMinTempC: null,
  storageMaxTempC: null
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">{label}</span>
      {children}
    </label>
  )
}

export function ProductForm({ open, initial, categories, onClose, onSubmit }: Props) {
  const [form, setForm] = useState<ProductInput>(EMPTY)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    if (initial) {
      setForm({
        productCode: initial.productCode,
        productName: initial.productName,
        genericName: initial.genericName,
        brandName: initial.brandName,
        category: initial.category,
        hsnCode: initial.hsnCode,
        gstRatePercent: initial.gstRatePercent,
        unitType: initial.unitType,
        purchasePrice: initial.purchasePrice,
        sellingPrice: initial.sellingPrice,
        mrp: initial.mrp,
        minimumStockLevel: initial.minimumStockLevel,
        notes: initial.notes,
        isScheduleH: initial.isScheduleH,
        isScheduleH1: initial.isScheduleH1,
        isScheduleX: initial.isScheduleX,
        requiresColdChain: initial.requiresColdChain,
        storageMinTempC: initial.storageMinTempC,
        storageMaxTempC: initial.storageMaxTempC
      })
    } else {
      setForm(EMPTY)
    }
  }, [open, initial])

  const set = <K extends keyof ProductInput>(key: K, value: ProductInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }))

  const num = (v: string) => (v === '' ? 0 : Number(v))

  async function submit() {
    setError(null)
    if (!form.productCode.trim() || !form.productName.trim()) {
      setError('Product code and name are required.')
      return
    }
    setBusy(true)
    try {
      await onSubmit(form)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Edit product' : 'Add product'}
      subtitle={initial ? initial.productName : 'Create a new product in the catalogue'}
      width={680}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={busy}>
            {busy ? 'Saving…' : initial ? 'Save changes' : 'Add product'}
          </button>
        </>
      }
    >
      {error && (
        <div className="badge badge-error mb-4 w-full justify-start px-3 py-2 rounded-md">{error}</div>
      )}
      <div className="grid grid-cols-2 gap-4">
        <Field label="Product code *">
          <input className="input" value={form.productCode} onChange={(e) => set('productCode', e.target.value)} />
        </Field>
        <Field label="Product name *">
          <input className="input" value={form.productName} onChange={(e) => set('productName', e.target.value)} />
        </Field>
        <Field label="Generic name">
          <input className="input" value={form.genericName} onChange={(e) => set('genericName', e.target.value)} />
        </Field>
        <Field label="Brand name">
          <input className="input" value={form.brandName} onChange={(e) => set('brandName', e.target.value)} />
        </Field>
        <Field label="Category">
          <input
            className="input"
            list="product-categories"
            value={form.category}
            onChange={(e) => set('category', e.target.value)}
          />
          <datalist id="product-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field label="HSN code">
          <input className="input" value={form.hsnCode} onChange={(e) => set('hsnCode', e.target.value)} />
        </Field>
        <Field label="GST rate %">
          <select
            className="input"
            value={form.gstRatePercent}
            onChange={(e) => set('gstRatePercent', Number(e.target.value))}
          >
            {GST_RATES.map((r) => (
              <option key={r} value={r}>
                {r}%
              </option>
            ))}
          </select>
        </Field>
        <Field label="Unit type">
          <select className="input" value={form.unitType} onChange={(e) => set('unitType', e.target.value as ProductInput['unitType'])}>
            {UNIT_TYPES.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Purchase price ₹">
          <input className="input" type="number" min={0} step="0.01" value={form.purchasePrice}
            onChange={(e) => set('purchasePrice', num(e.target.value))} />
        </Field>
        <Field label="Selling price ₹">
          <input className="input" type="number" min={0} step="0.01" value={form.sellingPrice}
            onChange={(e) => set('sellingPrice', num(e.target.value))} />
        </Field>
        <Field label="MRP ₹">
          <input className="input" type="number" min={0} step="0.01" value={form.mrp}
            onChange={(e) => set('mrp', num(e.target.value))} />
        </Field>
        <Field label="Minimum stock level">
          <input className="input" type="number" min={0} value={form.minimumStockLevel}
            onChange={(e) => set('minimumStockLevel', num(e.target.value))} />
        </Field>
      </div>
      <div className="mt-5 pt-4 border-t" style={{ borderColor: 'var(--color-hairline)' }}>
        <div className="eyebrow mb-2">Compliance & storage</div>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={form.isScheduleH} onChange={(e) => set('isScheduleH', e.target.checked)} />
            Schedule H
          </label>
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={form.isScheduleH1} onChange={(e) => set('isScheduleH1', e.target.checked)} />
            Schedule H1 <span className="text-[11px] text-[var(--color-mute)]">(requires register at billing)</span>
          </label>
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={form.isScheduleX} onChange={(e) => set('isScheduleX', e.target.checked)} />
            Schedule X
          </label>
          <label className="flex items-center gap-2 text-[13px]">
            <input
              type="checkbox"
              checked={form.requiresColdChain}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  requiresColdChain: e.target.checked,
                  // Seed the standard 2–8°C range when first enabling cold-chain.
                  storageMinTempC: e.target.checked && f.storageMinTempC == null ? 2 : f.storageMinTempC,
                  storageMaxTempC: e.target.checked && f.storageMaxTempC == null ? 8 : f.storageMaxTempC
                }))
              }
            />
            Cold chain (refrigerated)
          </label>
        </div>
        {form.requiresColdChain && (
          <div className="grid grid-cols-2 gap-4 mt-3 max-w-[320px]">
            <Field label="Min temp °C">
              <input className="input" type="number" step="0.1" value={form.storageMinTempC ?? ''}
                onChange={(e) => set('storageMinTempC', e.target.value === '' ? null : Number(e.target.value))} />
            </Field>
            <Field label="Max temp °C">
              <input className="input" type="number" step="0.1" value={form.storageMaxTempC ?? ''}
                onChange={(e) => set('storageMaxTempC', e.target.value === '' ? null : Number(e.target.value))} />
            </Field>
          </div>
        )}
      </div>

      <div className="mt-4">
        <Field label="Notes">
          <textarea className="input" rows={2} value={form.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}
