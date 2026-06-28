import { useCallback, useEffect, useState } from 'react'
import type { CashRegisterDayDTO, CashRegisterReport } from '@shared/dto'
import { round2, formatINR } from '@shared/money'
import { call } from '../../lib/api'
import { exportRegister } from '../../lib/registerExport'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'

const fmtDate = (s: string) => new Date(s).toLocaleDateString('en-IN')
const todayStr = () => new Date().toISOString().slice(0, 10)
const thisMonth = () => new Date().toISOString().slice(0, 7)

function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number)
  return {
    from: new Date(y, m - 1, 1, 0, 0, 0, 0).toISOString(),
    to: new Date(y, m, 0, 23, 59, 59, 999).toISOString()
  }
}

function Field({ label, value, onChange, disabled }: { label: string; value: number; onChange: (n: number) => void; disabled?: boolean }) {
  return (
    <label className="block">
      <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">{label}</span>
      <input className="input" type="number" min={0} step="0.01" value={value} disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  )
}

function Derived({ label, value, tone }: { label: string; value: string; tone?: 'in' | 'out' | 'warn' }) {
  const color = tone === 'warn' ? 'var(--color-error)' : tone === 'in' ? 'var(--color-success, #15803d)' : undefined
  return (
    <div className="card p-3">
      <div className="eyebrow mb-1">{label}</div>
      <div className="text-[18px] font-semibold" style={color ? { color } : undefined}>{value}</div>
    </div>
  )
}

export function CashRegisterPage() {
  const toast = useToast()
  const [date, setDate] = useState(todayStr())
  const [day, setDay] = useState<CashRegisterDayDTO | null>(null)
  const [opening, setOpening] = useState(0)
  const [otherIn, setOtherIn] = useState(0)
  const [otherOut, setOtherOut] = useState(0)
  const [actual, setActual] = useState(0)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<'close' | 'reopen' | null>(null)

  const [month, setMonth] = useState(thisMonth())
  const [history, setHistory] = useState<CashRegisterReport | null>(null)

  const loadDay = useCallback(async () => {
    try {
      const d = await call('cash:getDay', { date })
      setDay(d)
      setOpening(d.openingCash); setOtherIn(d.otherInflow); setOtherOut(d.otherOutflow)
      setActual(d.actualClosing); setNotes(d.notes)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to load day') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date])

  const loadHistory = useCallback(async () => {
    try { setHistory(await call('cash:report', monthRange(month))) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to load history') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month])

  useEffect(() => { loadDay() }, [loadDay])
  useEffect(() => { loadHistory() }, [loadHistory])

  const closed = day?.status === 'CLOSED'
  const cashSales = day?.cashSalesTotal ?? 0
  const cashExpenses = day?.cashExpensesTotal ?? 0
  // Live expected/variance from the server auto totals + the user's editable inputs.
  const expected = round2(opening + cashSales - cashExpenses + otherIn - otherOut)
  const variance = round2(actual - expected)

  async function save() {
    setBusy(true)
    try {
      await call('cash:save', { date, openingCash: opening, otherInflow: otherIn, otherOutflow: otherOut, actualClosing: actual, notes })
      toast.success('Cash day saved')
      await Promise.all([loadDay(), loadHistory()])
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to save') }
    finally { setBusy(false) }
  }

  async function closeDay() {
    setConfirm(null)
    setBusy(true)
    try {
      await call('cash:save', { date, openingCash: opening, otherInflow: otherIn, otherOutflow: otherOut, actualClosing: actual, notes })
      await call('cash:close', { date })
      toast.success('Day closed and locked')
      await Promise.all([loadDay(), loadHistory()])
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to close') }
    finally { setBusy(false) }
  }

  async function reopen() {
    setConfirm(null)
    setBusy(true)
    try {
      await call('cash:reopen', { date })
      toast.success('Day reopened')
      await Promise.all([loadDay(), loadHistory()])
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to reopen') }
    finally { setBusy(false) }
  }

  async function doExport(format: 'pdf' | 'csv') {
    if (!history || history.rows.length === 0) { toast.info('Nothing to export'); return }
    const range = monthRange(month)
    try {
      const { path } = await exportRegister({
        title: 'Daily Cash Register',
        subtitle: `Cash position by day — ${month}`,
        dateRange: { from: range.from, to: range.to },
        meta: [
          { label: 'Cash sales', value: formatINR(history.totalCashSales) },
          { label: 'Cash expenses', value: formatINR(history.totalCashExpenses) },
          { label: 'Net variance', value: formatINR(history.totalVariance) },
          { label: 'Days closed', value: String(history.daysClosed) }
        ],
        columns: [
          { header: 'Date', value: (r) => fmtDate(r.date) },
          { header: 'Opening', value: (r) => formatINR(r.openingCash), align: 'right' },
          { header: 'Cash sales', value: (r) => formatINR(r.cashSalesTotal), align: 'right' },
          { header: 'Cash expenses', value: (r) => formatINR(r.cashExpensesTotal), align: 'right' },
          { header: 'Other in', value: (r) => formatINR(r.otherInflow), align: 'right' },
          { header: 'Other out', value: (r) => formatINR(r.otherOutflow), align: 'right' },
          { header: 'Expected', value: (r) => formatINR(r.expectedClosing), align: 'right' },
          { header: 'Actual', value: (r) => formatINR(r.actualClosing), align: 'right' },
          { header: 'Variance', value: (r) => formatINR(r.variance), align: 'right' },
          { header: 'Status', value: (r) => r.status }
        ],
        rows: history.rows,
        format,
        fileBaseName: 'cash-register'
      })
      toast.success(`Cash register exported (${format.toUpperCase()})`)
      console.log(path)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Export failed') }
  }

  return (
    <Page title="Daily Cash Register" subtitle="Opening, auto cash sales & expenses, counted close, variance" actions={
      <>
        <button className="btn btn-secondary" onClick={() => doExport('pdf')}>Export PDF</button>
        <button className="btn btn-secondary" onClick={() => doExport('csv')}>Export Excel</button>
      </>
    }>
      <div className="card p-4 mb-4">
        <div className="flex items-center justify-between gap-4 mb-4">
          <label className="block">
            <span className="block text-[11px] text-[var(--color-mute)] mb-1">Day</span>
            <input className="input h-9" type="date" value={date} max={todayStr()} onChange={(e) => setDate(e.target.value || todayStr())} />
          </label>
          {closed
            ? <span className="px-2.5 py-1 rounded-md text-[12px] font-medium" style={{ background: 'var(--color-canvas-soft-2)', color: 'var(--color-ink)' }}>Closed{day?.closedAt ? ` · ${new Date(day.closedAt).toLocaleString('en-IN')}` : ''}</span>
            : <span className="px-2.5 py-1 rounded-md text-[12px] font-medium" style={{ background: 'var(--color-canvas-soft)', color: 'var(--color-mute)' }}>Open</span>}
        </div>

        <div className="grid grid-cols-3 gap-4 mb-4">
          <Field label="Opening cash (₹)" value={opening} onChange={setOpening} disabled={closed} />
          <Field label="Other cash in (₹)" value={otherIn} onChange={setOtherIn} disabled={closed} />
          <Field label="Other cash out (₹)" value={otherOut} onChange={setOtherOut} disabled={closed} />
        </div>

        <div className="grid grid-cols-4 gap-3 mb-4">
          <Derived label="Cash sales (auto)" value={formatINR(cashSales)} tone="in" />
          <Derived label="Cash expenses (auto)" value={formatINR(cashExpenses)} tone="out" />
          <Derived label="Expected in drawer" value={formatINR(expected)} />
          <Derived label="Variance" value={formatINR(variance)} tone={Math.abs(variance) > 0.009 ? 'warn' : undefined} />
        </div>

        <div className="grid grid-cols-3 gap-4 items-end">
          <Field label="Counted cash (actual) ₹" value={actual} onChange={setActual} disabled={closed} />
          <label className="block col-span-2">
            <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Notes</span>
            <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} disabled={closed} placeholder="Optional — handovers, deposits…" />
          </label>
        </div>

        {closed && day?.notes && day.notes.includes('[Reopened') && (
          <pre className="mt-3 text-[11px] text-[var(--color-mute)] whitespace-pre-wrap font-mono">{day.notes}</pre>
        )}

        <div className="flex justify-end gap-2 mt-4">
          {closed
            ? <button className="btn btn-secondary" onClick={() => setConfirm('reopen')} disabled={busy}>Reopen day</button>
            : <>
                <button className="btn btn-secondary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
                <button className="btn btn-primary" onClick={() => setConfirm('close')} disabled={busy}>Close day</button>
              </>}
        </div>
      </div>

      <div className="flex items-center justify-between mb-3">
        <h2 className="text-[15px] font-semibold">History</h2>
        <input className="input h-9 w-[160px]" type="month" value={month} onChange={(e) => setMonth(e.target.value || thisMonth())} />
      </div>

      {history && (
        <div className="grid grid-cols-4 gap-3 mb-4">
          <Derived label="Cash sales" value={formatINR(history.totalCashSales)} tone="in" />
          <Derived label="Cash expenses" value={formatINR(history.totalCashExpenses)} tone="out" />
          <Derived label="Net variance" value={formatINR(history.totalVariance)} tone={Math.abs(history.totalVariance) > 0.009 ? 'warn' : undefined} />
          <Derived label="Days closed" value={String(history.daysClosed)} />
        </div>
      )}

      <div className="card overflow-hidden">
        <table className="w-full border-collapse">
          <thead><tr>
            <th className="th">Date</th><th className="th text-right">Opening</th><th className="th text-right">Cash sales</th>
            <th className="th text-right">Cash exp.</th><th className="th text-right">Expected</th><th className="th text-right">Actual</th>
            <th className="th text-right">Variance</th><th className="th">Status</th>
          </tr></thead>
          <tbody>
            {(!history || history.rows.length === 0) && <tr><td className="td text-[var(--color-mute)] py-8 text-center" colSpan={8}>No cash days recorded this month.</td></tr>}
            {history?.rows.map((r) => (
              <tr key={r.date} className="hover:bg-[var(--color-canvas-soft)] cursor-pointer" onClick={() => setDate(r.date.slice(0, 10))}>
                <td className="td text-[13px]">{fmtDate(r.date)}</td>
                <td className="td text-right">{formatINR(r.openingCash)}</td>
                <td className="td text-right">{formatINR(r.cashSalesTotal)}</td>
                <td className="td text-right">{formatINR(r.cashExpensesTotal)}</td>
                <td className="td text-right">{formatINR(r.expectedClosing)}</td>
                <td className="td text-right">{formatINR(r.actualClosing)}</td>
                <td className="td text-right" style={Math.abs(r.variance) > 0.009 ? { color: 'var(--color-error)' } : undefined}>{formatINR(r.variance)}</td>
                <td className="td text-[12px]">{r.status === 'CLOSED' ? 'Closed' : 'Open'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-[var(--color-mute)] mt-3">Cash sales = cash received on CASH-mode invoices that day. Cash expenses = CASH-mode expenses that day. Closing freezes both as a snapshot; reopening appends a stamped correction note.</p>
      <ConfirmDialog
        open={confirm === 'close'}
        title="Close cash day"
        message="Close this day? The row will be locked and cash sales & expenses are frozen as a snapshot."
        confirmLabel="Close day"
        danger
        busy={busy}
        onConfirm={closeDay}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'reopen'}
        title="Reopen cash day"
        message="Reopen this day? A stamped correction note will be appended (append-only trail)."
        confirmLabel="Reopen day"
        busy={busy}
        onConfirm={reopen}
        onCancel={() => setConfirm(null)}
      />
    </Page>
  )
}
