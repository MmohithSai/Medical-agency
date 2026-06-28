import { HashRouter, Routes, Route, Outlet, Link } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { ToastProvider } from './lib/toast'
import { AuthProvider, useAuth } from './features/auth/AuthProvider'
import { LoginScreen } from './features/auth/LoginScreen'
import { ForcedChangePasswordScreen } from './features/auth/ChangePassword'
import { DashboardPage } from './features/dashboard/DashboardPage'
import { ProductsPage } from './features/products/ProductsPage'
import { SuppliersPage } from './features/suppliers/SuppliersPage'
import { CustomersPage } from './features/customers/CustomersPage'
import { PurchasesPage } from './features/purchases/PurchasesPage'
import { BillingPage } from './features/billing/BillingPage'
import { InvoicesPage } from './features/invoices/InvoicesPage'
import { InventoryPage } from './features/inventory/InventoryPage'
import { ExpiryPage } from './features/expiry/ExpiryPage'
import { H1RegisterPage } from './features/h1/H1RegisterPage'
import { ExpiryReturnRegisterPage } from './features/registers/ExpiryReturnRegisterPage'
import { FridgeLogPage } from './features/registers/FridgeLogPage'
import { DamageRegisterPage } from './features/registers/DamageRegisterPage'
import { ExpensesPage } from './features/expenses/ExpensesPage'
import { CashRegisterPage } from './features/cash/CashRegisterPage'
import { DeliveriesPage } from './features/delivery/DeliveriesPage'
import { ComplaintsPage } from './features/complaints/ComplaintsPage'
import { MissedSalesPage } from './features/missed/MissedSalesPage'
import { ReportsPage } from './features/reports/ReportsPage'
import { BackupPage } from './features/backup/BackupPage'
import { SettingsPage } from './features/settings/SettingsPage'
import { UsersPage } from './features/users/UsersPage'
import { SecurityLogPage } from './features/security/SecurityLogPage'
import { ImportPage } from './features/import/ImportPage'
import { BatchHistoryPage } from './features/inventory/BatchHistoryPage'

/** Admin-only route group. Workers reaching one of these directly see a "not authorised" page. */
function AdminGuard() {
  const { user } = useAuth()
  if (user?.role !== 'ADMIN') return <Forbidden />
  return <Outlet />
}

function Forbidden() {
  return (
    <div className="max-w-[1200px] mx-auto px-8 py-7">
      <div className="card p-8 text-center">
        <h1 className="text-[20px] font-semibold mb-2">Access restricted</h1>
        <p className="text-[14px] text-[var(--color-mute)] mb-4">
          You don't have permission to view this page. Ask an administrator if you need access.
        </p>
        <Link className="btn btn-primary inline-flex" to="/">Back to dashboard</Link>
      </div>
    </div>
  )
}

/** Routes are only mounted once a user is signed in (and past any forced password change). */
function AuthenticatedApp() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<AppShell />}>
          {/* Worker-accessible routes */}
          <Route index element={<DashboardPage />} />
          <Route path="billing" element={<BillingPage />} />
          <Route path="invoices" element={<InvoicesPage />} />
          <Route path="inventory" element={<InventoryPage />} />
          <Route path="customers" element={<CustomersPage />} />
          <Route path="delivery" element={<DeliveriesPage />} />
          <Route path="complaints" element={<ComplaintsPage />} />
          <Route path="missed-sales" element={<MissedSalesPage />} />
          <Route path="registers/fridge" element={<FridgeLogPage />} />

          {/* Admin-only routes */}
          <Route element={<AdminGuard />}>
            <Route path="purchases" element={<PurchasesPage />} />
            <Route path="products" element={<ProductsPage />} />
            <Route path="expiry" element={<ExpiryPage />} />
            <Route path="batches/history" element={<BatchHistoryPage />} />
            <Route path="registers/h1" element={<H1RegisterPage />} />
            <Route path="registers/expiry-returns" element={<ExpiryReturnRegisterPage />} />
            <Route path="registers/damage" element={<DamageRegisterPage />} />
            <Route path="expenses" element={<ExpensesPage />} />
            <Route path="cash" element={<CashRegisterPage />} />
            <Route path="suppliers" element={<SuppliersPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="import" element={<ImportPage />} />
            <Route path="users" element={<UsersPage />} />
            <Route path="security-log" element={<SecurityLogPage />} />
            <Route path="backup" element={<BackupPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
        </Route>
      </Routes>
    </HashRouter>
  )
}

/** Decides what to show based on the session: splash → login → forced password change → app. */
function AuthGate() {
  const { user, loading } = useAuth()
  if (loading) {
    return (
      <div className="h-full flex items-center justify-center text-[var(--color-mute)]" style={{ background: 'var(--color-canvas-soft)' }}>
        Loading…
      </div>
    )
  }
  if (!user) return <LoginScreen />
  if (user.mustChangePassword) return <ForcedChangePasswordScreen />
  return <AuthenticatedApp />
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <AuthGate />
      </AuthProvider>
    </ToastProvider>
  )
}
