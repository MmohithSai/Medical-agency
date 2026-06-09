import { useCallback, useEffect, useMemo, useState } from 'react'
import type { H1RegisterEntryDTO, H1RegisterQuery } from '@shared/dto'
import { call } from '../../lib/api'
import { exportRegister } from '../../lib/registerExport'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'

const fmtDate = (s: string) => new Date(s).toLocaleDateString('en-IN')

export function H1RegisterPage() {
  const toast = useToast()
  const [rows, setRows] = useState<H1RegisterEntryDTO[]>([])
  const [q, setQ] = useState<H1RegisterQuery>({})

  const load = useCallback(async () => {
    try { setRows(await call('h1:list', q)) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to load') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  useEffect(() => { const t = setTimeout(load, 180); return () => clearTimeout(t) }, [load])

  // An original entry is "voided" when a correction row references it.
  const voidedIds = useMemo(() => {
    const s = new Set<string>()
    for (const r of rows) if (r.isCorrection && r.correctsEntryId) s.add(r.correctsEntryId)
    return s
  }, [rows])

  // The register itself shows the original supply records; corrections annotate them.
  const originals = useMemo(() => rows.filter((r) => !r.isCorrection), [rows])

  const setField = (k: keyof H1RegisterQuery, v: string) => setQ((p) => ({ ...p, [k]: v || undefined }))

  async function doExport(format: 'pdf' | 'csv') {
    if (originals.length === 0) { toast.info('Nothing to export'); return }
    try {
      const { path } = await exportRegister({
        title: 'Schedule H1 Register',
        subtitle: 'Record of supply (Drugs & Cosmetics Rules, Schedule H1)',
        dateRange: q.from && q.to ? { from: q.from, to: q.to } : undefined,
        meta: [{ label: 'Entries', value: String(originals.length) }, { label: 'Retention', value: '≥ 3 years' }],
        columns: [
          { header: 'Supply date', value: (r) => fmtDate(r.supplyDate) },
          { header: 'Invoice', value: (r) => r.invoiceNumber },
          { header: 'Drug', value: (r) => r.drugNameSnapshot },
          { header: 'Qty', value: (r) => r.quantity, align: 'right' },
          { header: 'Patient', value: (r) => r.patientName },
          { header: 'Patient address', value: (r) => r.patientAddress },
          { header: 'Patient phone', value: (r) => r.patientPhone },
          { header: 'Prescriber', value: (r) => r.prescriberName },
          { header: 'Reg. no.', value: (r) => r.prescriberRegNo },
          { header: 'Prescriber address', value: (r) => r.prescriberAddress },
          { header: 'Status', value: (r) => (voidedIds.has(r.id) ? 'VOIDED (cancelled)' : 'Active') }
        ],
        rows: originals,
        format,
        fileBaseName: 'schedule-h1-register'
      })
      toast.success(`H1 register exported (${format.toUpperCase()})`)
      console.log(path)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Export failed') }
  }

  async function openScan(path: string | null) {
    if (!path) return
    try { await call('attachment:open', { relativePath: path }) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Could not open scan') }
  }

  return (
    <Page title="Schedule H1 Register" subtitle="Statutory record of supply · append-only · retained ≥ 3 years" actions={
      <>
        <button className="btn btn-secondary" onClick={() => doExport('pdf')}>Export PDF</button>
        <button className="btn btn-secondary" onClick={() => doExport('csv')}>Export Excel</button>
      </>
    }>
      <div className="card mb-4 p-3 grid grid-cols-5 gap-3">
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">From</span><input className="input h-9" type="date" value={q.from ?? ''} onChange={(e) => setField('from', e.target.value)} /></label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">To</span><input className="input h-9" type="date" value={q.to ?? ''} onChange={(e) => setField('to', e.target.value)} /></label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">Patient</span><input className="input h-9" value={q.patient ?? ''} onChange={(e) => setField('patient', e.target.value)} /></label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">Prescriber</span><input className="input h-9" value={q.prescriber ?? ''} onChange={(e) => setField('prescriber', e.target.value)} /></label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">Drug</span><input className="input h-9" value={q.drug ?? ''} onChange={(e) => setField('drug', e.target.value)} /></label>
      </div>

      <div className="card overflow-hidden">
        <table className="w-full border-collapse">
          <thead><tr>
            <th className="th">Supply date</th><th className="th">Invoice</th><th className="th">Drug</th><th className="th text-right">Qty</th>
            <th className="th">Patient</th><th className="th">Prescriber</th><th className="th">Rx</th><th className="th">Status</th>
          </tr></thead>
          <tbody>
            {originals.length === 0 && <tr><td className="td text-[var(--color-mute)] py-8 text-center" colSpan={8}>No H1 supplies recorded for this filter.</td></tr>}
            {originals.map((r) => {
              const voided = voidedIds.has(r.id)
              return (
                <tr key={r.id} className={voided ? 'opacity-60' : ''}>
                  <td className="td text-[13px]">{fmtDate(r.supplyDate)}</td>
                  <td className="td font-mono text-[12px]">{r.invoiceNumber}</td>
                  <td className="td">{r.drugNameSnapshot}</td>
                  <td className="td text-right">{r.quantity}</td>
                  <td className="td text-[13px]">{r.patientName}{r.patientPhone ? ` · ${r.patientPhone}` : ''}</td>
                  <td className="td text-[13px]">Dr {r.prescriberName}{r.prescriberRegNo ? ` · ${r.prescriberRegNo}` : ''}</td>
                  <td className="td">{r.prescriptionImagePath ? <button className="btn btn-ghost h-7 px-2 text-[12px]" onClick={() => openScan(r.prescriptionImagePath)}>View</button> : <span className="text-[var(--color-mute)] text-[12px]">—</span>}</td>
                  <td className="td">{voided ? <span className="badge badge-error">Voided</span> : <span className="badge badge-ok">Active</span>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-[var(--color-mute)] mt-3">Entries are never edited or deleted. Cancelling an invoice appends a void correction; the original record is retained for inspection.</p>
    </Page>
  )
}
