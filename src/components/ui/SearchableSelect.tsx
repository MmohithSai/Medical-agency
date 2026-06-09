import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../Icon'

export interface SelectOption {
  value: string
  label: string
  /** Optional secondary text shown muted next to the label and included in search. */
  hint?: string
}

interface SearchableSelectProps {
  value: string
  onChange: (value: string) => void
  options: SelectOption[]
  placeholder?: string
  disabled?: boolean
  /** 'md' = 40px (forms), 'sm' = 36px (table rows). */
  size?: 'md' | 'sm'
  /** Show the search box only when there are more than this many options. */
  searchThreshold?: number
  className?: string
  ariaLabel?: string
}

/**
 * Accessible combobox: looks like the app's `.input` dropdown but lets you both
 * scroll the list and type to filter. The search box auto-hides when there are
 * only a few options (see `searchThreshold`). Popover is fixed-positioned so it
 * is never clipped inside tables/modals with `overflow-hidden`.
 */
export function SearchableSelect({
  value,
  onChange,
  options,
  placeholder = 'Select…',
  disabled = false,
  size = 'md',
  searchThreshold = 8,
  className = '',
  ariaLabel,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [coords, setCoords] = useState<{ left: number; top: number; width: number; up: boolean }>({ left: 0, top: 0, width: 0, up: false })

  const triggerRef = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  const selected = useMemo(() => options.find((o) => o.value === value) ?? null, [options, value])
  const showSearch = options.length > searchThreshold

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return options
    return options.filter((o) => o.label.toLowerCase().includes(q) || (o.hint ?? '').toLowerCase().includes(q))
  }, [options, query])

  const place = () => {
    const el = triggerRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const below = window.innerHeight - r.bottom
    const up = below < 280 && r.top > below
    setCoords({ left: r.left, top: up ? r.top : r.bottom, width: r.width, up })
  }

  // Reposition while open; close on outside click / Escape.
  useLayoutEffect(() => {
    if (!open) return
    place()
    const onScroll = () => place()
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (triggerRef.current?.contains(t) || popRef.current?.contains(t)) return
      setOpen(false)
    }
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    document.addEventListener('mousedown', onDown)
    return () => {
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
      document.removeEventListener('mousedown', onDown)
    }
  }, [open])

  // Focus search + reset highlight to the current selection when opening.
  useEffect(() => {
    if (!open) { setQuery(''); return }
    const idx = filtered.findIndex((o) => o.value === value)
    setActive(idx >= 0 ? idx : 0)
    if (showSearch) searchRef.current?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => { setActive(0) }, [query])

  const choose = (opt: SelectOption) => { onChange(opt.value); setOpen(false) }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(true) }
      return
    }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, filtered.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (filtered[active]) choose(filtered[active]) }
    else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); triggerRef.current?.focus() }
  }

  const h = size === 'sm' ? 'h-9' : 'h-10'

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((o) => !o)}
        onKeyDown={onKeyDown}
        className={`input ${h} flex items-center justify-between gap-2 text-left ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'} ${className}`}
      >
        <span className={`truncate ${selected ? '' : 'text-[var(--color-mute)]'}`}>
          {selected ? selected.label : placeholder}
          {selected?.hint && <span className="text-[var(--color-mute)]"> · {selected.hint}</span>}
        </span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-[var(--color-mute)]"><path d="m6 9 6 6 6-6" /></svg>
      </button>

      {open && (
        <div
          ref={popRef}
          className="card p-0 overflow-hidden"
          style={{
            position: 'fixed',
            left: coords.left,
            width: coords.width,
            ...(coords.up ? { bottom: window.innerHeight - coords.top + 4 } : { top: coords.top + 4 }),
            zIndex: 60,
            boxShadow: 'var(--shadow-float)',
          }}
          role="listbox"
        >
          {showSearch && (
            <div className="flex items-center gap-2 px-3 h-10 border-b" style={{ borderColor: 'var(--color-hairline)' }}>
              <span className="text-[var(--color-mute)]"><Icon name="search" size={14} /></span>
              <input
                ref={searchRef}
                className="flex-1 bg-transparent outline-none text-[14px]"
                placeholder="Search…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onKeyDown}
              />
            </div>
          )}
          <div className="max-h-[240px] overflow-y-auto py-1">
            {filtered.length === 0 && <div className="px-3 py-3 text-[13px] text-[var(--color-mute)]">No matches</div>}
            {filtered.map((o, i) => (
              <button
                key={o.value}
                type="button"
                role="option"
                aria-selected={o.value === value}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(o)}
                className="w-full text-left px-3 py-2 text-[14px] flex items-center justify-between gap-2"
                style={{ background: i === active ? 'var(--color-canvas-soft-2)' : 'transparent' }}
              >
                <span className="truncate">
                  {o.label}
                  {o.hint && <span className="text-[var(--color-mute)]"> · {o.hint}</span>}
                </span>
                {o.value === value && (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-[var(--color-link)]"><path d="M20 6 9 17l-5-5" /></svg>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  )
}
