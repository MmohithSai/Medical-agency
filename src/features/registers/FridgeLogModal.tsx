import { useEffect, useMemo, useState } from 'react'
import type { FridgeUnitDTO, FridgeLogInput } from '@shared/dto'
import { FRIDGE_SLOTS, type FridgeSlot } from '@shared/enums'
import { Modal } from '../../components/ui/Modal'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'

interface Props {
  open: boolean
  units: FridgeUnitDTO[]
  presetUnitId?: string
  presetSlot?: FridgeSlot
  onClose: () => void
  onDone: () => void
}

const today = () => new Date().toISOString().slice(0, 10)

export function FridgeLogModal({ open, units, presetUnitId, presetSlot, onClose, onDone }: Props) {
  const toast = useToast()
  const [unitId, setUnitId] = useState('')
  const [date, setDate] = useState(today())
  const [slot, setSlot] = useState<FridgeSlot>('AM')
  const [current, setCurrent] = useState(5)
  const [min, setMin] = useState(4)
  const [max, setMax] = useState(6)
  const [excursionAction, setExcursionAction] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) {
      setUnitId(presetUnitId || units[0]?.id || '')
      setDate(today()); setSlot(presetSlot || 'AM')
      setCurrent(5); setMin(4); setMax(6); setExcursionAction('')
    }
  }, [open, presetUnitId, presetSlot, units])

  const unit = useMemo(() => units.find((u) => u.id === unitId), [units, unitId])
  const outOfRange = !!unit && (min < unit.minTempC || max > unit.maxTempC || current < unit.minTempC || current > unit.maxTempC)

  async function submit() {
    if (!unitId) { toast.error('Select a fridge unit'); return }
    if (max < min) { toast.error('Max temp cannot be below min temp'); return }
    if (outOfRange && !excursionAction.trim()) { toast.error('Out of range — record the action taken'); return }
    setBusy(true)
    try {
      const input: FridgeLogInput = { fridgeUnitId: unitId, date, slot, currentTempC: current, minTempC: min, maxTempC: max, excursionAction }
      await call('fridge:logTemp', input)
      toast.success('Reading recorded')
      onDone()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to record')
    } finally { setBusy(false) }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record temperature reading"
      subtitle={unit ? `Allowed range ${unit.minTempC}–${unit.maxTempC}°C` : 'Twice daily (AM / PM)'}
      width={560}
      footer={<>
        <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn btn-primary" onClick={submit} disabled={busy}>{busy ? 'Saving…' : 'Save reading'}</button>
      </>}
    >
      <div className="grid grid-cols-3 gap-4">
        <label className="block col-span-2">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Fridge unit</span>
          <select className="input" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
            {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Slot</span>
          <select className="input" value={slot} onChange={(e) => setSlot(e.target.value as FridgeSlot)}>
            {FRIDGE_SLOTS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Date</span>
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Current °C</span>
          <input className="input" type="number" step="0.1" value={current} onChange={(e) => setCurrent(Number(e.target.value))} />
        </label>
        <div />
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Min °C (since last)</span>
          <input className="input" type="number" step="0.1" value={min} onChange={(e) => setMin(Number(e.target.value))} />
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Max °C (since last)</span>
          <input className="input" type="number" step="0.1" value={max} onChange={(e) => setMax(Number(e.target.value))} />
        </label>
      </div>

      {outOfRange && (
        <div className="mt-4">
          <div className="badge badge-error mb-2">Out of range — excursion. Action taken is required.</div>
          <textarea className="input" rows={2} value={excursionAction} onChange={(e) => setExcursionAction(e.target.value)} placeholder="e.g. moved stock to backup fridge, called technician, quarantined affected products…" />
        </div>
      )}
    </Modal>
  )
}
