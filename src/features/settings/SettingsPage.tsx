import { useEffect, useState } from 'react'
import type { SettingsDTO, SettingsInput } from '@shared/dto'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-[var(--color-mute)] mt-1">{hint}</span>}
    </label>
  )
}

export function SettingsPage() {
  const toast = useToast()
  const [s, setS] = useState<SettingsDTO | null>(null)
  const [busy, setBusy] = useState(false)
  const [reconciling, setReconciling] = useState(false)

  useEffect(() => {
    call('settings:get', undefined).then(setS).catch((e) => toast.error(e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!s) return <Page title="Settings"><div className="card px-6 py-10 text-[var(--color-mute)]">Loading…</div></Page>

  const set = <K extends keyof SettingsDTO>(k: K, v: SettingsDTO[K]) => setS({ ...s, [k]: v })

  async function save() {
    if (!s) return
    setBusy(true)
    try {
      const input: SettingsInput = {
        agencyName: s.agencyName,
        gstNumber: s.gstNumber,
        drugLicenseNumber: s.drugLicenseNumber,
        address: s.address,
        phone: s.phone,
        email: s.email,
        stateCode: s.stateCode,
        logoPath: s.logoPath,
        invoicePrefix: s.invoicePrefix,
        invoiceNumberStart: s.invoiceNumberStart,
        lowStockDefault: s.lowStockDefault,
        backupKeepCount: s.backupKeepCount
      }
      const updated = await call('settings:update', input)
      setS(updated)
      toast.success('Settings saved')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to save')
    } finally {
      setBusy(false)
    }
  }

  async function recalc() {
    setReconciling(true)
    try {
      const r = await call('inventory:reconcile', undefined)
      toast.success(r.updated > 0 ? `Recalculated stock — fixed ${r.updated} product(s)` : 'Stock is consistent')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed')
    } finally {
      setReconciling(false)
    }
  }

  return (
    <Page
      title="Settings"
      subtitle="Agency details appear on every GST invoice"
      actions={<button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>}
    >
      <div className="grid grid-cols-2 gap-6 max-w-[900px]">
        <div className="card p-5">
          <div className="eyebrow mb-3">Business</div>
          <div className="space-y-4">
            <Field label="Agency name"><input className="input" value={s.agencyName} onChange={(e) => set('agencyName', e.target.value)} /></Field>
            <Field label="GSTIN"><input className="input" value={s.gstNumber} onChange={(e) => set('gstNumber', e.target.value)} /></Field>
            <Field label="Drug licence number(s)"><input className="input" value={s.drugLicenseNumber} onChange={(e) => set('drugLicenseNumber', e.target.value)} /></Field>
            <Field label="State code" hint="2-digit GST state code (e.g. 27 = Maharashtra). Used for CGST/SGST vs IGST.">
              <input className="input" value={s.stateCode} onChange={(e) => set('stateCode', e.target.value)} />
            </Field>
          </div>
        </div>

        <div className="card p-5">
          <div className="eyebrow mb-3">Contact</div>
          <div className="space-y-4">
            <Field label="Address"><textarea className="input" rows={2} value={s.address} onChange={(e) => set('address', e.target.value)} /></Field>
            <Field label="Phone"><input className="input" value={s.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
            <Field label="Email"><input className="input" value={s.email} onChange={(e) => set('email', e.target.value)} /></Field>
          </div>
        </div>

        <div className="card p-5">
          <div className="eyebrow mb-3">Invoice numbering</div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Prefix"><input className="input" value={s.invoicePrefix} onChange={(e) => set('invoicePrefix', e.target.value)} /></Field>
            <Field label="Start number"><input className="input" type="number" min={1} value={s.invoiceNumberStart} onChange={(e) => set('invoiceNumberStart', Number(e.target.value))} /></Field>
            <Field label="Next number" hint="Advances automatically with each sale (gapless).">
              <input className="input" type="number" value={s.invoiceNextNumber} disabled />
            </Field>
          </div>
        </div>

        <div className="card p-5">
          <div className="eyebrow mb-3">Inventory & maintenance</div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Default low-stock level"><input className="input" type="number" min={0} value={s.lowStockDefault} onChange={(e) => set('lowStockDefault', Number(e.target.value))} /></Field>
            <Field label="Backups to keep"><input className="input" type="number" min={1} value={s.backupKeepCount} onChange={(e) => set('backupKeepCount', Number(e.target.value))} /></Field>
          </div>
          <div className="mt-4 pt-4 border-t" style={{ borderColor: 'var(--color-hairline)' }}>
            <div className="text-[13px] text-[var(--color-body)] mb-2">Recalculate every product's stock from its batch quantities (self-heals drift).</div>
            <button className="btn btn-secondary" onClick={recalc} disabled={reconciling}>{reconciling ? 'Recalculating…' : 'Recalculate stock'}</button>
          </div>
        </div>
      </div>
    </Page>
  )
}
