import { useEffect, useState } from 'react'
import type { ExpenseDTO, ExpenseInput } from '@shared/dto'
import { EXPENSE_CATEGORIES, EXPENSE_PAYMENT_MODES, type ExpenseCategory, type ExpensePaymentMode } from '@shared/enums'
import { Modal } from '../../components/ui/Modal'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'

export const CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  RENT: 'Rent',
  ELECTRICITY: 'Electricity',
  SALARY: 'Salary',
  DELIVERY: 'Delivery',
  INTERNET: 'Internet / phone',
  MISC: 'Miscellaneous'
}

const PAYMENT_LABEL: Record<ExpensePaymentMode, string> = {
  CASH: 'Cash',
  UPI: 'UPI',
  BANK: 'Bank transfer'
}

const todayStr = () => new Date().toISOString().slice(0, 10)

interface Props {
  open: boolean
  /** When set, the modal edits this expense; otherwise it creates a new one. */
  editing?: ExpenseDTO | null
  onClose: () => void
  onDone: () => void
}

export function ExpenseModal({ open, editing, onClose, onDone }: Props) {
  const toast = useToast()
  const [date, setDate] = useState(todayStr())
  const [category, setCategory] = useState<ExpenseCategory>('RENT')
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState(0)
  const [paymentMode, setPaymentMode] = useState<ExpensePaymentMode>('CASH')
  const [isRecurring, setIsRecurring] = useState(false)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    if (editing) {
      setDate(editing.date.slice(0, 10))
      setCategory(editing.category)
      setDescription(editing.description)
      setAmount(editing.amount)
      setPaymentMode(editing.paymentMode)
      setIsRecurring(editing.isRecurring)
      setNotes(editing.notes)
    } else {
      setDate(todayStr()); setCategory('RENT'); setDescription(''); setAmount(0)
      setPaymentMode('CASH'); setIsRecurring(false); setNotes('')
    }
  }, [open, editing])

  async function submit() {
    if (amount <= 0) { toast.error('Amount must be greater than zero'); return }
    setBusy(true)
    try {
      const input: ExpenseInput = { date, category, description, amount, paymentMode, isRecurring, notes }
      if (editing) {
        await call('expense:update', { id: editing.id, ...input })
        toast.success('Expense updated')
      } else {
        await call('expense:create', input)
        toast.success('Expense recorded')
      }
      onDone()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to save expense')
    } finally { setBusy(false) }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit expense' : 'Record expense'}
      subtitle="Operational spend — cash expenses also feed the daily cash register"
      width={560}
      footer={<>
        <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn btn-primary" onClick={submit} disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add expense'}</button>
      </>}
    >
      <div className="grid grid-cols-2 gap-4">
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Date</span>
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Category</span>
          <select className="input" value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)}>
            {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Amount (₹)</span>
          <input className="input" type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Paid via</span>
          <select className="input" value={paymentMode} onChange={(e) => setPaymentMode(e.target.value as ExpensePaymentMode)}>
            {EXPENSE_PAYMENT_MODES.map((m) => <option key={m} value={m}>{PAYMENT_LABEL[m]}</option>)}
          </select>
        </label>
        <label className="block col-span-2">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Description</span>
          <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. June shop rent" />
        </label>
        <label className="block col-span-2">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Notes</span>
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" />
        </label>
        <label className="col-span-2 flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={isRecurring} onChange={(e) => setIsRecurring(e.target.checked)} />
          <span className="text-[13px] text-[var(--color-body)]">Recurring expense (repeats monthly)</span>
        </label>
      </div>
    </Modal>
  )
}
