// Minimal inline icon set (offline, no icon font). 16px stroke icons.
type IconName =
  | 'dashboard'
  | 'billing'
  | 'invoice'
  | 'purchase'
  | 'product'
  | 'inventory'
  | 'expiry'
  | 'supplier'
  | 'customer'
  | 'report'
  | 'backup'
  | 'settings'
  | 'plus'
  | 'search'
  | 'pill'
  | 'cash'
  | 'expense'
  | 'delivery'
  | 'complaint'
  | 'missed'
  | 'users'
  | 'import'
  | 'history'

const PATHS: Record<IconName, string> = {
  dashboard: 'M3 3h7v7H3zM14 3h7v4h-7zM14 10h7v11h-7zM3 13h7v8H3z',
  billing: 'M4 3h16v18l-3-2-3 2-3-2-3 2zM8 8h8M8 12h8',
  invoice: 'M6 2h9l5 5v15H6zM14 2v6h6M9 13h6M9 17h6',
  purchase: 'M3 4h2l2.4 12.4a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.6L22 8H6M9 22a1 1 0 1 0 0-2 1 1 0 0 0 0 2M18 22a1 1 0 1 0 0-2 1 1 0 0 0 0 2',
  product: 'M21 8l-9-5-9 5 9 5zM3 8v8l9 5 9-5V8M12 13v8',
  inventory: 'M3 4h18v4H3zM5 8v12h14V8M9 12h6',
  expiry: 'M12 8v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18',
  supplier: 'M1 3h13v10H1zM14 7h4l3 3v3h-7zM5 18a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3M17 18a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3',
  customer: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87',
  report: 'M3 3v18h18M8 16V9M13 16V5M18 16v-4',
  backup: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2l-.4-2.6H9.9l-.4 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7 7 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2l.4 2.6h4.2l.4-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.07-.4.1-.8.1-1.2',
  plus: 'M12 5v14M5 12h14',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16M21 21l-4.3-4.3',
  pill: 'M10.5 20.5a7 7 0 0 1-9.9-9.9l5-5a7 7 0 0 1 9.9 9.9zM8 8l8 8',
  cash: 'M2 6h20v12H2zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M5 9v6M19 9v6',
  expense: 'M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
  delivery: 'M1 3h13v13H1zM14 8h4l3 3v5h-7zM5.5 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4M17.5 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
  complaint: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM12 7v4M12 14h.01',
  missed: 'M10.3 3.6 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.6a2 2 0 0 0-3.4 0M12 9v4M12 17h.01',
  users: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  import: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  history: 'M3 3v5h5M3.05 13a9 9 0 1 0 2.6-6.4L3 8M12 7v5l4 2'
}

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={PATHS[name]} />
    </svg>
  )
}

export type { IconName }
