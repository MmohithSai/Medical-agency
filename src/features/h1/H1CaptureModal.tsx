import { useEffect, useState } from 'react'
import type { ProductDTO, H1CaptureInput } from '@shared/dto'
import { Modal } from '../../components/ui/Modal'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'

interface Props {
  open: boolean
  product: ProductDTO | null
  initial?: H1CaptureInput
  onClose: () => void
  onSave: (capture: H1CaptureInput) => void
}

const blank = (productId: string): H1CaptureInput => ({
  productId,
  patientName: '',
  patientAddress: '',
  patientPhone: '',
  prescriberName: '',
  prescriberAddress: '',
  prescriberRegNo: '',
  prescriberPhone: '',
  prescriptionImagePath: null
})

function Field({ label, children, required }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">{label}{required && <span className="text-[var(--color-error)]"> *</span>}</span>
      {children}
    </label>
  )
}

export function H1CaptureModal({ open, product, initial, onClose, onSave }: Props) {
  const toast = useToast()
  const [f, setF] = useState<H1CaptureInput>(blank(product?.id ?? ''))
  const [attaching, setAttaching] = useState(false)

  useEffect(() => {
    if (open) setF(initial ?? blank(product?.id ?? ''))
  }, [open, product, initial])

  const set = <K extends keyof H1CaptureInput>(k: K, v: H1CaptureInput[K]) => setF((p) => ({ ...p, [k]: v }))

  async function attach() {
    setAttaching(true)
    try {
      const res = await call('attachment:pick', { category: 'prescriptions' })
      if (res) { set('prescriptionImagePath', res.relativePath); toast.success('Prescription attached') }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Attach failed')
    } finally { setAttaching(false) }
  }

  function save() {
    if (!f.patientName.trim()) { toast.error('Patient name is required'); return }
    if (!f.prescriberName.trim()) { toast.error('Prescriber name is required'); return }
    onSave({ ...f, productId: product?.id ?? f.productId })
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Schedule H1 — record of supply"
      subtitle={product ? `${product.productName} · mandatory before billing` : ''}
      width={640}
      footer={<>
        <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={save}>Save H1 details</button>
      </>}
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label="Patient name" required><input className="input" value={f.patientName} onChange={(e) => set('patientName', e.target.value)} /></Field>
        <Field label="Patient phone"><input className="input" value={f.patientPhone ?? ''} onChange={(e) => set('patientPhone', e.target.value)} /></Field>
        <div className="col-span-2">
          <Field label="Patient address"><input className="input" value={f.patientAddress ?? ''} onChange={(e) => set('patientAddress', e.target.value)} /></Field>
        </div>
        <Field label="Prescriber (doctor) name" required><input className="input" value={f.prescriberName} onChange={(e) => set('prescriberName', e.target.value)} /></Field>
        <Field label="Prescriber reg. no."><input className="input" value={f.prescriberRegNo ?? ''} onChange={(e) => set('prescriberRegNo', e.target.value)} /></Field>
        <Field label="Prescriber phone"><input className="input" value={f.prescriberPhone ?? ''} onChange={(e) => set('prescriberPhone', e.target.value)} /></Field>
        <Field label="Prescriber address"><input className="input" value={f.prescriberAddress ?? ''} onChange={(e) => set('prescriberAddress', e.target.value)} /></Field>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <button className="btn btn-secondary" onClick={attach} disabled={attaching}>{attaching ? 'Attaching…' : 'Attach prescription scan'}</button>
        {f.prescriptionImagePath
          ? <span className="text-[12px] text-[var(--color-mute)] truncate">{f.prescriptionImagePath}</span>
          : <span className="text-[12px] text-[var(--color-mute)]">Optional — image or PDF</span>}
      </div>
    </Modal>
  )
}
