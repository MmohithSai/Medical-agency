import { useEffect, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { Icon, type IconName } from './Icon'
import { useAuth } from '../features/auth/AuthProvider'
import { ChangePasswordModal } from '../features/auth/ChangePassword'
import { GlobalSearch } from '../features/search/GlobalSearch'

interface NavItem {
  to: string
  label: string
  icon: IconName
  worker?: boolean // visible to WORKER role; otherwise admin-only
}

const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Overview',
    items: [{ to: '/', label: 'Dashboard', icon: 'dashboard', worker: true }]
  },
  {
    section: 'Transactions',
    items: [
      { to: '/billing', label: 'New Sale', icon: 'billing', worker: true },
      { to: '/invoices', label: 'Invoices', icon: 'invoice', worker: true },
      { to: '/purchases', label: 'Purchases', icon: 'purchase' }
    ]
  },
  {
    section: 'Catalogue',
    items: [
      { to: '/products', label: 'Products', icon: 'product' },
      { to: '/inventory', label: 'Inventory', icon: 'inventory', worker: true },
      { to: '/expiry', label: 'Expiry', icon: 'expiry' },
      { to: '/batches/history', label: 'Batch History', icon: 'history' }
    ]
  },
  {
    section: 'Contacts',
    items: [
      { to: '/suppliers', label: 'Suppliers', icon: 'supplier' },
      { to: '/customers', label: 'Customers', icon: 'customer', worker: true }
    ]
  },
  {
    section: 'Registers',
    items: [
      { to: '/registers/h1', label: 'Schedule H1', icon: 'report' },
      { to: '/registers/expiry-returns', label: 'Expiry / Returns', icon: 'expiry' },
      { to: '/registers/fridge', label: 'Fridge Temp Log', icon: 'inventory', worker: true },
      { to: '/registers/damage', label: 'Damage', icon: 'expiry' }
    ]
  },
  {
    section: 'Financial',
    items: [
      { to: '/expenses', label: 'Expenses', icon: 'expense' },
      { to: '/cash', label: 'Cash Register', icon: 'cash' }
    ]
  },
  {
    section: 'Operations',
    items: [
      { to: '/delivery', label: 'Home Delivery', icon: 'delivery', worker: true },
      { to: '/complaints', label: 'Complaints', icon: 'complaint', worker: true },
      { to: '/missed-sales', label: 'Missed Sales', icon: 'missed', worker: true }
    ]
  },
  {
    section: 'System',
    items: [
      { to: '/reports', label: 'Reports', icon: 'report' },
      { to: '/import', label: 'Import Data', icon: 'import' },
      { to: '/users', label: 'Users', icon: 'users' },
      { to: '/security-log', label: 'Security Log', icon: 'history' },
      { to: '/backup', label: 'Backup', icon: 'backup' },
      { to: '/settings', label: 'Settings', icon: 'settings' }
    ]
  }
]

export function AppShell() {
  const { user, logout } = useAuth()
  const [pwOpen, setPwOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)

  // WORKER sees only the items flagged `worker`; ADMIN sees everything. Empty sections drop out.
  const isAdmin = user?.role === 'ADMIN'
  const nav = NAV
    .map((g) => ({ section: g.section, items: g.items.filter((i) => isAdmin || i.worker) }))
    .filter((g) => g.items.length > 0)

  // Ctrl/⌘-K opens global search from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="flex h-full">
      <aside
        className="w-[232px] shrink-0 h-full flex flex-col border-r"
        style={{ background: 'var(--color-canvas)', borderColor: 'var(--color-hairline)' }}
      >
        <div className="h-16 flex items-center gap-2 px-5 border-b" style={{ borderColor: 'var(--color-hairline)' }}>
          <div
            className="w-7 h-7 rounded-md flex items-center justify-center text-white"
            style={{ background: 'var(--color-ink)' }}
          >
            <Icon name="pill" size={16} />
          </div>
          <div className="leading-tight">
            <div className="text-[14px] font-semibold">Medical Agency</div>
            <div className="eyebrow">Inventory · Billing</div>
          </div>
        </div>

        <div className="px-3 pt-3">
          <button
            className="w-full flex items-center gap-2 h-8 px-2 rounded-md text-[13px] text-[var(--color-mute)] border transition-colors hover:text-[var(--color-ink)] hover:bg-[var(--color-canvas-soft)]"
            style={{ borderColor: 'var(--color-hairline)' }}
            onClick={() => setSearchOpen(true)}
          >
            <Icon name="search" size={15} />
            <span className="flex-1 text-left">Search…</span>
            <span className="text-[11px] opacity-70">Ctrl K</span>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-3">
          {nav.map((group) => (
            <div key={group.section} className="mb-4">
              <div className="eyebrow px-2 mb-1">{group.section}</div>
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 px-2 h-8 rounded-md text-[13px] mb-0.5 transition-colors ${
                      isActive
                        ? 'bg-[var(--color-canvas-soft-2)] text-[var(--color-ink)] font-medium'
                        : 'text-[var(--color-body)] hover:bg-[var(--color-canvas-soft)] hover:text-[var(--color-ink)]'
                    }`
                  }
                >
                  <Icon name={item.icon} size={16} />
                  {item.label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="px-3 py-3 border-t" style={{ borderColor: 'var(--color-hairline)' }}>
          <div className="flex items-center gap-2.5 px-2">
            <div
              className="w-7 h-7 rounded-full flex items-center justify-center text-[12px] font-semibold text-white shrink-0"
              style={{ background: 'var(--color-ink)' }}
            >
              {(user?.username ?? '?').slice(0, 1).toUpperCase()}
            </div>
            <div className="leading-tight min-w-0">
              <div className="text-[13px] font-medium truncate">{user?.username ?? '—'}</div>
              <div className="eyebrow">{user?.role ?? ''} · Offline</div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 mt-2">
            <button
              className="flex-1 text-[12px] h-7 rounded-md text-[var(--color-body)] hover:bg-[var(--color-canvas-soft)] transition-colors"
              onClick={() => setPwOpen(true)}
            >
              Change password
            </button>
            <button
              className="flex-1 text-[12px] h-7 rounded-md text-[var(--color-body)] hover:bg-[var(--color-canvas-soft)] transition-colors"
              onClick={() => void logout()}
            >
              Sign out
            </button>
          </div>
        </div>
      </aside>

      <ChangePasswordModal open={pwOpen} onClose={() => setPwOpen(false)} />
      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />

      <main className="flex-1 h-full overflow-y-auto">
        <Outlet />
      </main>
    </div>
  )
}

/** Standard page wrapper with a header. */
export function Page({
  title,
  subtitle,
  actions,
  children
}: {
  title: string
  subtitle?: string
  actions?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="max-w-[1200px] mx-auto px-8 py-7">
      <div className="flex items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="text-[24px] font-semibold leading-8 tracking-tight">{title}</h1>
          {subtitle && <p className="text-[14px] text-[var(--color-mute)] mt-1">{subtitle}</p>}
        </div>
        {actions && <div className="flex items-center gap-2 pt-1">{actions}</div>}
      </div>
      {children}
    </div>
  )
}
