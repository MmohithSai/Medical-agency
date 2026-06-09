import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { ProductDTO } from '@shared/dto'
import { formatINR } from '@shared/money'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'

type Filter = 'all' | 'low' | 'out'

export function InventoryPage() {
  const toast = useToast()
  const [params] = useSearchParams()
  const [rows, setRows] = useState<ProductDTO[]>([])
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>((params.get('filter') as Filter) || 'all')

  const load = useCallback(async () => {
    try {
      setRows(await call('inventory:list', {
        search: search.trim() || undefined,
        onlyActive: true,
        lowStock: filter === 'low',
        outOfStock: filter === 'out'
      }))
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to load') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, filter])

  useEffect(() => { const t = setTimeout(load, 160); return () => clearTimeout(t) }, [load])

  const value = useMemo(() => rows.reduce((s, p) => s + p.currentStock * p.purchasePrice, 0), [rows])

  const tabs: { id: Filter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'low', label: 'Low stock' },
    { id: 'out', label: 'Out of stock' }
  ]

  return (
    <Page title="Inventory" subtitle={`${rows.length} items · value ${formatINR(value)}`}>
      <div className="flex items-center gap-3 mb-4">
        <div className="card px-3 py-2 flex items-center gap-2 flex-1" style={{ maxWidth: 360 }}>
          <input className="flex-1 bg-transparent outline-none text-[14px]" placeholder="Search inventory…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="flex gap-1">
          {tabs.map((t) => (
            <button key={t.id} onClick={() => setFilter(t.id)} className={`btn h-9 ${filter === t.id ? 'btn-primary' : 'btn-secondary'}`}>{t.label}</button>
          ))}
        </div>
      </div>
      <div className="card overflow-hidden">
        <table className="w-full border-collapse">
          <thead><tr><th className="th">Code</th><th className="th">Product</th><th className="th">Category</th><th className="th text-right">Min</th><th className="th text-right">Stock</th><th className="th text-right">Value</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td className="td text-[var(--color-mute)] py-8 text-center" colSpan={6}>Nothing to show.</td></tr>}
            {rows.map((p) => {
              const low = p.currentStock <= p.minimumStockLevel
              const out = p.currentStock <= 0
              return (
                <tr key={p.id} className="hover:bg-[var(--color-canvas-soft)]">
                  <td className="td font-mono text-[12px]">{p.productCode}</td>
                  <td className="td font-medium">{p.productName}</td>
                  <td className="td text-[var(--color-body)]">{p.category || '—'}</td>
                  <td className="td text-right text-[var(--color-body)]">{p.minimumStockLevel}</td>
                  <td className="td text-right"><span className={out ? 'badge badge-error' : low ? 'badge badge-warn' : ''}>{p.currentStock} {p.unitType.toLowerCase()}</span></td>
                  <td className="td text-right">{formatINR(p.currentStock * p.purchasePrice)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Page>
  )
}
