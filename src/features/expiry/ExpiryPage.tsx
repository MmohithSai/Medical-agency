import { useCallback, useEffect, useState } from 'react'
import type { BatchDTO, SupplierDTO } from '@shared/dto'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'
import { GoodsReturnModal } from './GoodsReturnModal'

type Bucket = 'expired' | '30' | '60' | '90'

function daysLeft(expiry: string): number {
  const ms = new Date(new Date(expiry).toDateString()).getTime() - new Date(new Date().toDateString()).getTime()
  return Math.round(ms / 86400000)
}

export function ExpiryPage() {
  const toast = useToast()
  const [bucket, setBucket] = useState<Bucket>('30')
  const [rows, setRows] = useState<BatchDTO[]>([])
  const [suppliers, setSuppliers] = useState<SupplierDTO[]>([])
  const [actionBatch, setActionBatch] = useState<BatchDTO | null>(null)

  const load = useCallback(async () => {
    try {
      const query = bucket === 'expired' ? { expired: true } : { withinDays: Number(bucket) }
      setRows(await call('inventory:expiry', query))
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to load') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bucket])

  useEffect(() => { load() }, [load])
  useEffect(() => { call('supplier:list', undefined).then(setSuppliers).catch(() => {}) }, [])

  const tabs: { id: Bucket; label: string }[] = [
    { id: 'expired', label: 'Expired' },
    { id: '30', label: 'Within 30 days' },
    { id: '60', label: 'Within 60 days' },
    { id: '90', label: 'Within 90 days' }
  ]

  return (
    <Page title="Expiry management" subtitle="Batches with remaining stock, by expiry window">
      <div className="flex gap-1 mb-4">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setBucket(t.id)} className={`btn h-9 ${bucket === t.id ? 'btn-primary' : 'btn-secondary'}`}>{t.label}</button>
        ))}
      </div>
      <div className="card overflow-hidden">
        <table className="w-full border-collapse">
          <thead><tr><th className="th">Product</th><th className="th">Code</th><th className="th">Batch</th><th className="th">Expiry</th><th className="th text-right">Days</th><th className="th text-right">Qty</th><th className="th"></th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td className="td text-[var(--color-mute)] py-8 text-center" colSpan={7}>No batches in this window.</td></tr>}
            {rows.map((b) => {
              const d = daysLeft(b.expiryDate)
              return (
                <tr key={b.id} className="hover:bg-[var(--color-canvas-soft)]">
                  <td className="td font-medium">{b.productName ?? '—'}</td>
                  <td className="td font-mono text-[12px]">{b.productCode ?? '—'}</td>
                  <td className="td font-mono text-[12px]">{b.batchNumber}</td>
                  <td className="td text-[13px]">{new Date(b.expiryDate).toLocaleDateString('en-IN')}</td>
                  <td className="td text-right"><span className={d < 0 ? 'badge badge-error' : d <= 30 ? 'badge badge-warn' : ''}>{d < 0 ? `${-d}d ago` : `${d}d`}</span></td>
                  <td className="td text-right">{b.quantity} {(b.unitType ?? '').toLowerCase()}</td>
                  <td className="td text-right"><button className="btn btn-secondary h-7 text-[12px]" onClick={() => setActionBatch(b)}>Return / Dispose</button></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <GoodsReturnModal
        open={!!actionBatch}
        batch={actionBatch}
        suppliers={suppliers}
        onClose={() => setActionBatch(null)}
        onDone={() => { setActionBatch(null); load() }}
      />
    </Page>
  )
}
