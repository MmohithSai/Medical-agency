import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { GlobalSearchItem, GlobalSearchType } from '@shared/dto'
import { call } from '../../lib/api'

const TYPE_LABEL: Record<GlobalSearchType, string> = {
  product: 'Product',
  customer: 'Customer',
  supplier: 'Supplier',
  invoice: 'Invoice'
}

function routeFor(item: GlobalSearchItem): string {
  switch (item.type) {
    case 'invoice': return `/invoices?focus=${item.id}`
    case 'product': return '/products'
    case 'customer': return '/customers'
    case 'supplier': return '/suppliers'
  }
}

export function GlobalSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<GlobalSearchItem[]>([])
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setQuery(''); setItems([]); setActive(0)
      setTimeout(() => inputRef.current?.focus(), 0)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const q = query.trim()
    if (q.length < 2) { setItems([]); return }
    let cancelled = false
    const t = setTimeout(async () => {
      try {
        const res = await call('search:global', { query: q })
        if (!cancelled) { setItems(res.items); setActive(0) }
      } catch { if (!cancelled) setItems([]) }
    }, 180)
    return () => { cancelled = true; clearTimeout(t) }
  }, [query, open])

  if (!open) return null

  const choose = (item: GlobalSearchItem) => { onClose(); navigate(routeFor(item)) }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') return onClose()
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, items.length - 1)) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
    if (e.key === 'Enter' && items[active]) { e.preventDefault(); choose(items[active]) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-6" style={{ background: '#17171733' }} onMouseDown={onClose}>
      <div className="card mt-[10vh] w-full max-w-[560px] overflow-hidden" style={{ boxShadow: 'var(--shadow-modal)' }} onMouseDown={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          className="w-full px-4 py-3 text-[15px] outline-none border-b bg-transparent"
          style={{ borderColor: 'var(--color-hairline)' }}
          placeholder="Search products, customers, suppliers, invoices…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <div className="max-h-[50vh] overflow-y-auto">
          {query.trim().length >= 2 && items.length === 0 && (
            <div className="px-4 py-6 text-[13px] text-[var(--color-mute)] text-center">No matches.</div>
          )}
          {items.map((item, i) => (
            <button
              key={`${item.type}-${item.id}`}
              className={`w-full text-left px-4 py-2.5 flex items-center gap-3 ${i === active ? 'bg-[var(--color-canvas-soft-2)]' : 'hover:bg-[var(--color-canvas-soft)]'}`}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(item)}
            >
              <span className="eyebrow shrink-0 w-[64px]">{TYPE_LABEL[item.type]}</span>
              <span className="min-w-0">
                <span className="block text-[14px] truncate">{item.label}</span>
                {item.sublabel && <span className="block text-[12px] text-[var(--color-mute)] truncate">{item.sublabel}</span>}
              </span>
            </button>
          ))}
        </div>
        <div className="px-4 py-2 border-t text-[11px] text-[var(--color-mute)] flex justify-between" style={{ borderColor: 'var(--color-hairline)' }}>
          <span>↑ ↓ to navigate · Enter to open</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  )
}
