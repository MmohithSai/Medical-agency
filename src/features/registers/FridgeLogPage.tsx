import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { FridgeUnitDTO, FridgeLogDTO, FridgeLogQuery, FridgeTodayStatus } from '@shared/dto'
import type { FridgeSlot } from '@shared/enums'
import { call } from '../../lib/api'
import { exportRegister } from '../../lib/registerExport'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'
import { useAuth } from '../auth/AuthProvider'
import { FridgeLogModal } from './FridgeLogModal'

const fmtDate = (s: string) => new Date(s).toLocaleDateString('en-IN')

export function FridgeLogPage() {
  const toast = useToast()
  const navigate = useNavigate()
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN' // M4: only admins manage fridge units (createUnit is admin-only)
  const [units, setUnits] = useState<FridgeUnitDTO[]>([])
  const [status, setStatus] = useState<FridgeTodayStatus | null>(null)
  const [rows, setRows] = useState<FridgeLogDTO[]>([])
  const [q, setQ] = useState<FridgeLogQuery>({})
  const [modal, setModal] = useState<{ unitId?: string; slot?: FridgeSlot } | null>(null)

  // new-unit form
  const [newName, setNewName] = useState('')
  const [newMin, setNewMin] = useState(2)
  const [newMax, setNewMax] = useState(8)

  const loadCore = useCallback(async () => {
    try {
      const [u, st] = await Promise.all([call('fridge:listUnits', undefined), call('fridge:todayStatus', undefined)])
      setUnits(u); setStatus(st)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to load') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const loadLogs = useCallback(async () => {
    try { setRows(await call('fridge:listLogs', q)) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to load') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  useEffect(() => { loadCore() }, [loadCore])
  useEffect(() => { const t = setTimeout(loadLogs, 160); return () => clearTimeout(t) }, [loadLogs])

  const refresh = () => { loadCore(); loadLogs() }
  const setField = (k: keyof FridgeLogQuery, v: string) => setQ((p) => ({ ...p, [k]: v || undefined }))

  async function addUnit() {
    if (!newName.trim()) { toast.error('Unit name is required'); return }
    try {
      await call('fridge:createUnit', { name: newName.trim(), minTempC: newMin, maxTempC: newMax })
      toast.success('Fridge unit added'); setNewName(''); setNewMin(2); setNewMax(8); loadCore()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed') }
  }

  async function doExport(format: 'pdf' | 'csv') {
    if (rows.length === 0) { toast.info('Nothing to export'); return }
    try {
      const { path } = await exportRegister({
        title: 'Refrigerator Temperature Log',
        subtitle: 'Cold-chain monitoring (twice daily AM/PM)',
        dateRange: q.from && q.to ? { from: q.from, to: q.to } : undefined,
        columns: [
          { header: 'Date', value: (r) => fmtDate(r.date) },
          { header: 'Slot', value: (r) => r.slot },
          { header: 'Unit', value: (r) => r.fridgeUnitName },
          { header: 'Current °C', value: (r) => r.currentTempC, align: 'right' },
          { header: 'Min °C', value: (r) => r.minTempC, align: 'right' },
          { header: 'Max °C', value: (r) => r.maxTempC, align: 'right' },
          { header: 'Allowed', value: (r) => `${r.allowedMinC}–${r.allowedMaxC}` },
          { header: 'In range', value: (r) => (r.withinRange ? 'Yes' : 'NO — excursion') },
          { header: 'Action taken', value: (r) => r.excursionAction }
        ],
        rows,
        format,
        fileBaseName: 'fridge-temperature-log'
      })
      toast.success(`Log exported (${format.toUpperCase()})`)
      console.log(path)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Export failed') }
  }

  return (
    <Page title="Refrigerator Temperature Log" subtitle="Cold-chain · twice daily (AM/PM) · append-only" actions={
      <>
        <button className="btn btn-secondary" onClick={() => doExport('pdf')}>Export PDF</button>
        <button className="btn btn-secondary" onClick={() => doExport('csv')}>Export Excel</button>
        <button className="btn btn-primary" onClick={() => setModal({})} disabled={units.length === 0}>Record reading</button>
      </>
    }>
      {/* Today's status */}
      <div className="card mb-4 p-4">
        <div className="eyebrow mb-3">Today's readings</div>
        {units.length === 0 && <div className="text-[13px] text-[var(--color-mute)]">No fridge units yet — add one below.</div>}
        <div className="grid grid-cols-3 gap-3">
          {(status?.units ?? []).map((u) => (
            <div key={u.unitId} className="border rounded-md p-3" style={{ borderColor: 'var(--color-hairline)' }}>
              <div className="text-[14px] font-medium mb-2">{u.name}</div>
              <div className="flex gap-2">
                {(['AM', 'PM'] as FridgeSlot[]).map((slot) => {
                  const done = slot === 'AM' ? u.amDone : u.pmDone
                  return done
                    ? <span key={slot} className="badge badge-ok">{slot} ✓</span>
                    : <button key={slot} className="badge badge-warn cursor-pointer" onClick={() => setModal({ unitId: u.unitId, slot })}>{slot} due</button>
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Manage units — admin only (M4: workers record readings, they don't create units) */}
      {isAdmin && (
      <div className="card mb-4 p-3 flex items-end gap-3">
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">New unit name</span><input className="input h-9" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Vaccine fridge 1" /></label>
        <label className="block w-24"><span className="block text-[11px] text-[var(--color-mute)] mb-1">Min °C</span><input className="input h-9" type="number" step="0.1" value={newMin} onChange={(e) => setNewMin(Number(e.target.value))} /></label>
        <label className="block w-24"><span className="block text-[11px] text-[var(--color-mute)] mb-1">Max °C</span><input className="input h-9" type="number" step="0.1" value={newMax} onChange={(e) => setNewMax(Number(e.target.value))} /></label>
        <button className="btn btn-secondary h-9" onClick={addUnit}>Add unit</button>
      </div>
      )}

      {/* History filters */}
      <div className="card mb-4 p-3 grid grid-cols-3 gap-3">
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">From</span><input className="input h-9" type="date" value={q.from ?? ''} onChange={(e) => setField('from', e.target.value)} /></label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">To</span><input className="input h-9" type="date" value={q.to ?? ''} onChange={(e) => setField('to', e.target.value)} /></label>
        <label className="block"><span className="block text-[11px] text-[var(--color-mute)] mb-1">Unit</span>
          <select className="input h-9" value={q.fridgeUnitId ?? ''} onChange={(e) => setField('fridgeUnitId', e.target.value)}>
            <option value="">All units</option>
            {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </label>
      </div>

      <div className="card overflow-hidden">
        <table className="w-full border-collapse">
          <thead><tr>
            <th className="th">Date</th><th className="th">Slot</th><th className="th">Unit</th>
            <th className="th text-right">Current</th><th className="th text-right">Min</th><th className="th text-right">Max</th>
            <th className="th">Status</th><th className="th">Action taken</th>
          </tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td className="td text-[var(--color-mute)] py-8 text-center" colSpan={8}>No readings for this filter.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className={r.withinRange ? '' : 'bg-[var(--color-error-soft,#fdecec)]'}>
                <td className="td text-[13px]">{fmtDate(r.date)}</td>
                <td className="td">{r.slot}</td>
                <td className="td">{r.fridgeUnitName}</td>
                <td className="td text-right">{r.currentTempC}°</td>
                <td className="td text-right">{r.minTempC}°</td>
                <td className="td text-right">{r.maxTempC}°</td>
                <td className="td">{r.withinRange ? <span className="badge badge-ok">In range</span> : <span className="badge badge-error">Excursion</span>}</td>
                <td className="td text-[13px]">{r.excursionAction || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-[var(--color-mute)] mt-3">
        Append-only cold-chain record. Excursions require an action note; affected cold-chain stock can be written off in the{' '}
        <button className="underline text-[var(--color-link,var(--color-ink))] hover:opacity-80" onClick={() => navigate('/registers/damage')}>Damage register</button>.
      </p>

      <FridgeLogModal open={!!modal} units={units} presetUnitId={modal?.unitId} presetSlot={modal?.slot} onClose={() => setModal(null)} onDone={() => { setModal(null); refresh() }} />
    </Page>
  )
}
