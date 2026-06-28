import { useCallback, useEffect, useState } from 'react'
import type { ExpenseDTO, ExpenseReport } from '@shared/dto'
import { EXPENSE_CATEGORIES, type ExpenseCategory } from '@shared/enums'
import { formatINR } from '@shared/money'
import { call } from '../../lib/api'
import { exportRegister } from '../../lib/registerExport'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { ExpenseModal, CATEGORY_LABEL } from './ExpenseModal'

const fmtDate = (s: string) => new Date(s).toLocaleDateString('en-IN')
const PAYMENT_LABEL: Record<string, string> = { CASH: 'Cash', UPI: 'UPI', BANK: 'Bank' }

/** YYYY-MM of the current month for the <input type="month"> default. */
const thisMonth = () => new Date().toISOString().slice(0, 7)

/** First/last day (ISO) of a YYYY-MM month string. */
function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number)
  const from = new Date(y, m - 1, 1, 0, 0, 0, 0)
  const to = new Date(y, m, 0, 23, 59, 59, 999)
  return { from: from.toISOString(), to: to.toISOString() }
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'spend' }) {
  return (
    <div className="card p-4">
      <div className="eyebrow mb-1">{label}</div>
      <div className={`text-[20px] font-semibold ${tone === 'spend' ? 'text-[var(--color-error)]' : ''}`}>{value}</div>
    </div>
  )
}

export function ExpensesPage() {
  const toast = useToast()
  const [month, setMonth] = useState(thisMonth())
  const [category, setCategory] = useState<ExpenseCategory | ''>('')
  const [rows, setRows] = useState<ExpenseDTO[]>([])
  const [report, setReport] = useState<ExpenseReport | null>(null)
  const [suggestions, setSuggestions] = useState<ExpenseDTO[]>([])
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<ExpenseDTO | null>(null)
  const [pendingDelete, setPendingDelete] = useState<ExpenseDTO | null>(null)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    const range = monthRange(month)
    try {
      const [list, rep] = await Promise.all([
        call('expense:list', { ...range, category: category || undefined }),
        call('expense:report', range)
      ])
      setRows(list); setReport(rep)

      // Recurring auto-suggest: recurring items from the previous month not yet logged this month.
      const [py, pm] = month.split('-').map(Number)
      const prev = new Date(py, pm - 2, 1)
      const prevMonth = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`
      const prevList = await call('expense:list', monthRange(prevMonth))
      const loggedKeys = new Set(list.map((e) => `${e.category}|${e.description.trim().toLowerCase()}`))
      const sugg = prevList.filter((e) => e.isRecurring && !loggedKeys.has(`${e.category}|${e.description.trim().toLowerCase()}`))
      // Dedupe by key.
      const seen = new Set<string>()
      setSuggestions(sugg.filter((e) => {
        const k = `${e.category}|${e.description.trim().toLowerCase()}`
        if (seen.has(k)) return false
        seen.add(k); return true
      }))
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to load') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, category])

  useEffect(() => { load() }, [load])

  async function addSuggestion(s: ExpenseDTO) {
    const range = monthRange(month)
    try {
      await call('expense:create', {
        date: range.from.slice(0, 10),
        category: s.category,
        description: s.description,
        amount: s.amount,
        paymentMode: s.paymentMode,
        isRecurring: true,
        notes: s.notes
      })
      toast.success(`Added recurring ${CATEGORY_LABEL[s.category]}`)
      load()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to add') }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleting(true)
    try {
      await call('expense:delete', { id: pendingDelete.id })
      toast.success('Expense deleted')
      setPendingDelete(null)
      load()
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Failed to delete') }
    finally { setDeleting(false) }
  }

  async function doExport(format: 'pdf' | 'csv') {
    if (rows.length === 0) { toast.info('Nothing to export'); return }
    const range = monthRange(month)
    try {
      const { path } = await exportRegister({
        title: 'Expense Register',
        subtitle: `Operational spend — ${month}`,
        dateRange: { from: range.from, to: range.to },
        meta: report ? [
          { label: 'Entries', value: String(report.totalCount) },
          { label: 'Total spend', value: formatINR(report.totalAmount) },
          { label: 'Recurring', value: String(report.recurringCount) }
        ] : undefined,
        columns: [
          { header: 'Date', value: (r) => fmtDate(r.date) },
          { header: 'Category', value: (r) => CATEGORY_LABEL[r.category] },
          { header: 'Description', value: (r) => r.description },
          { header: 'Paid via', value: (r) => PAYMENT_LABEL[r.paymentMode] ?? r.paymentMode },
          { header: 'Recurring', value: (r) => (r.isRecurring ? 'Yes' : 'No') },
          { header: 'Amount', value: (r) => formatINR(r.amount), align: 'right' },
          { header: 'Notes', value: (r) => r.notes }
        ],
        rows,
        format,
        fileBaseName: 'expense-register'
      })
      toast.success(`Expenses exported (${format.toUpperCase()})`)
      console.log(path)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Export failed') }
  }

  return (
    <Page title="Expenses" subtitle="Monthly operational spend by category" actions={
      <>
        <button className="btn btn-secondary" onClick={() => doExport('pdf')}>Export PDF</button>
        <button className="btn btn-secondary" onClick={() => doExport('csv')}>Export Excel</button>
        <button className="btn btn-primary" onClick={() => { setEditing(null); setModalOpen(true) }}>Add expense</button>
      </>
    }>
      {report && (
        <div className="grid grid-cols-3 gap-3 mb-4">
          <Stat label="Total spend" value={formatINR(report.totalAmount)} tone="spend" />
          <Stat label="Entries" value={String(report.totalCount)} />
          <Stat label="Recurring items" value={String(report.recurringCount)} />
        </div>
      )}

      {report && report.byCategory.length > 0 && (
        <div className="card mb-4 p-4">
          <div className="eyebrow mb-2">By category</div>
          <div className="flex flex-wrap gap-2">
            {report.byCategory.map((c) => (
              <div key={c.category} className="px-3 py-1.5 rounded-md text-[13px] border" style={{ borderColor: 'var(--color-hairline)', background: 'var(--color-canvas-soft)' }}>
                <span className="font-medium">{CATEGORY_LABEL[c.category]}</span>
                <span className="text-[var(--color-mute)]"> · {c.count} · </span>
                <span className="font-medium">{formatINR(c.total)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {suggestions.length > 0 && (
        <div className="card mb-4 p-4" style={{ borderColor: 'var(--color-hairline)' }}>
          <div className="eyebrow mb-2">Recurring — not yet logged this month</div>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <button key={s.id} className="px-3 py-1.5 rounded-md text-[13px] border hover:bg-[var(--color-canvas-soft)] transition-colors" style={{ borderColor: 'var(--color-hairline)' }} onClick={() => addSuggestion(s)}>
                + {CATEGORY_LABEL[s.category]}{s.description ? ` · ${s.description}` : ''} · {formatINR(s.amount)}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="card mb-4 p-3 grid grid-cols-2 gap-3">
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">Month</span><input className="input h-9" type="month" value={month} onChange={(e) => setMonth(e.target.value || thisMonth())} /></label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">Category</span>
          <select className="input h-9" value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory | '')}>
            <option value="">All</option>
            {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
          </select>
        </label>
      </div>

      <div className="card overflow-hidden">
        <table className="w-full border-collapse">
          <thead><tr>
            <th className="th">Date</th><th className="th">Category</th><th className="th">Description</th>
            <th className="th">Paid via</th><th className="th text-right">Amount</th><th className="th"></th>
          </tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td className="td text-[var(--color-mute)] py-8 text-center" colSpan={6}>No expenses for this filter.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-[var(--color-canvas-soft)]">
                <td className="td text-[13px]">{fmtDate(r.date)}</td>
                <td className="td">{CATEGORY_LABEL[r.category]}{r.isRecurring && <span className="ml-1.5 text-[10px] text-[var(--color-mute)] uppercase tracking-wide">recurring</span>}</td>
                <td className="td text-[13px]">{r.description || '—'}</td>
                <td className="td text-[13px]">{PAYMENT_LABEL[r.paymentMode] ?? r.paymentMode}</td>
                <td className="td text-right font-medium">{formatINR(r.amount)}</td>
                <td className="td text-right whitespace-nowrap">
                  <button className="text-[12px] text-[var(--color-mute)] hover:text-[var(--color-ink)] mr-3" onClick={() => { setEditing(r); setModalOpen(true) }}>Edit</button>
                  <button className="text-[12px] text-[var(--color-error)] hover:underline" onClick={() => setPendingDelete(r)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ExpenseModal open={modalOpen} editing={editing} onClose={() => setModalOpen(false)} onDone={() => { setModalOpen(false); load() }} />
      <ConfirmDialog
        open={!!pendingDelete}
        title="Delete expense"
        message={pendingDelete ? `Delete this ${CATEGORY_LABEL[pendingDelete.category]} expense of ${formatINR(pendingDelete.amount)}? This cannot be undone.` : ''}
        confirmLabel="Delete"
        danger
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </Page>
  )
}
