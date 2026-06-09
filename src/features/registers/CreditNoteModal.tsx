import { useEffect, useState } from 'react'
import type { GoodsReturnDTO, CreditNoteInput } from '@shared/dto'
import { Modal } from '../../components/ui/Modal'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { formatINR } from '@shared/money'

interface Props {
  open: boolean
  entry: GoodsReturnDTO | null
  onClose: () => void
  onDone: () => void
}

const today = () => new Date().toISOString().slice(0, 10)

export function CreditNoteModal({ open, entry, onClose, onDone }: Props) {
  const toast = useToast()
  const [ref, setRef] = useState('')
  const [date, setDate] = useState(today())
  const [amount, setAmount] = useState(0)
  const [itc, setItc] = useState<number | ''>('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open && entry) {
      setRef(entry.creditNoteRef || '')
      setDate(entry.creditNoteDate ? entry.creditNoteDate.slice(0, 10) : today())
      setAmount(entry.creditNoteAmount ?? entry.costValue)
      setItc(entry.itcReversedAmount ?? '')
    }
  }, [open, entry])

  if (!entry) return null

  async function submit() {
    if (!ref.trim()) { toast.error('Credit note reference is required'); return }
    setBusy(true)
    try {
      const input: CreditNoteInput = {
        creditNoteRef: ref.trim(),
        creditNoteDate: date,
        creditNoteAmount: amount,
        itcReversedAmount: itc === '' ? null : Number(itc)
      }
      await call('goodsReturn:attachCreditNote', { id: entry!.id, ...input })
      toast.success('Credit note recorded')
      onDone()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to record')
    } finally { setBusy(false) }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record supplier credit note"
      subtitle={`${entry.productNameSnapshot} · batch ${entry.batchNumber} · ${entry.supplierName || 'supplier'}`}
      width={520}
      footer={<>
        <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn btn-primary" onClick={submit} disabled={busy}>{busy ? 'Saving…' : 'Save credit note'}</button>
      </>}
    >
      <div className="grid grid-cols-2 gap-4">
        <label className="block col-span-2">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Credit note reference</span>
          <input className="input" value={ref} onChange={(e) => setRef(e.target.value)} />
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Credit note date</span>
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Credit note amount ₹</span>
          <input className="input" type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
        </label>
        <label className="block col-span-2">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">ITC reversed ₹ (informational)</span>
          <input className="input" type="number" min={0} step="0.01" value={itc} onChange={(e) => setItc(e.target.value === '' ? '' : Number(e.target.value))} placeholder="If input tax credit was availed on the original purchase" />
        </label>
      </div>
      <div className="mt-3 text-[12px] text-[var(--color-mute)]">Stock loss basis for this return: {formatINR(entry.costValue)} (CBIC Circular 72/46/2018-GST).</div>
    </Modal>
  )
}
