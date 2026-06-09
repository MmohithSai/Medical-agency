// M16 RBAC — the single source of truth for what each role may do.
// Used by the Electron main process (IPC gate + service guards) AND the renderer
// (sidebar visibility + route guards), so UI and backend can never drift apart.
import type { IpcChannel } from './ipc'
import type { UserRole } from './enums'

/**
 * Channels callable with NO active session (the login / forced-password-change screens).
 * Everything else requires a signed-in user.
 */
export const PUBLIC_CHANNELS: ReadonlySet<string> = new Set<IpcChannel>([
  'app:ping',
  'auth:status',
  'auth:login'
])

/**
 * Channels a WORKER may invoke. Anything not listed here requires ADMIN.
 * Deny-by-default: new channels are admin-only until explicitly added.
 *
 * Workers can: create invoices, view catalogue/contacts/inventory, run home deliveries,
 * complaints, missed sales, and record fridge temperatures. They cannot cancel invoices,
 * touch purchases/products mastering, expenses, cash, GST/other reports, settings, users,
 * backups, or any stock write-off register.
 */
export const WORKER_CHANNELS: ReadonlySet<string> = new Set<IpcChannel>([
  'app:ping',
  // auth (a worker manages their own session + password)
  'auth:status', 'auth:login', 'auth:logout', 'auth:changePassword',
  // settings — read only (invoices/PDF need agency info); update is admin-only
  'settings:get',
  // catalogue — read only
  'product:list', 'product:get', 'product:categories',
  'batch:listByProduct',
  'supplier:list',
  'customer:list', 'customer:invoices',
  // sales — create + view/reprint own invoices (NOT cancel)
  'sale:preview', 'sale:create',
  'invoice:list', 'invoice:get', 'invoice:pdf',
  // inventory views
  'inventory:list', 'inventory:expiry', 'inventory:audit',
  'dashboard:summary',
  'search:global',
  // fridge temperature recording (not unit management)
  'fridge:listUnits', 'fridge:logTemp', 'fridge:listLogs', 'fridge:todayStatus',
  // operational ledgers
  'delivery:create', 'delivery:setStatus', 'delivery:list',
  'complaint:create', 'complaint:setStatus', 'complaint:list',
  'missedSale:create', 'missedSale:setStatus', 'missedSale:list', 'missedSale:report',
  // offline attachments (delivery proof, etc.) + shared export of the lists above
  'attachment:pick', 'attachment:open', 'attachment:reveal',
  'register:export'
])

/** Whether a given role (or no session) may call a channel. */
export function isChannelAllowed(channel: string, role: UserRole | null): boolean {
  if (role === 'ADMIN') return true
  if (role === 'WORKER') return WORKER_CHANNELS.has(channel)
  return PUBLIC_CHANNELS.has(channel)
}

/**
 * Renderer route paths a WORKER may open. Admin-only routes render a "not authorised"
 * page if reached directly, and are hidden from the sidebar.
 */
export const WORKER_ROUTES: ReadonlySet<string> = new Set<string>([
  '/',
  '/billing',
  '/invoices',
  '/inventory',
  '/customers',
  '/delivery',
  '/complaints',
  '/missed-sales',
  '/registers/fridge'
])

/** Whether a role may view a renderer route. */
export function isRouteAllowed(path: string, role: UserRole | null): boolean {
  if (role === 'ADMIN') return true
  if (role === 'WORKER') return WORKER_ROUTES.has(path)
  return false
}
