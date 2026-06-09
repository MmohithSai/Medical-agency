import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { DashboardSummary, FridgeTodayStatus } from '@shared/dto'
import { formatINR } from '@shared/money'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'
import { Icon, type IconName } from '../../components/Icon'

function Card({ label, value, tone, onClick }: { label: string; value: string; tone?: 'warn' | 'error'; onClick?: () => void }) {
  return (
    <button className="card p-5 text-left hover:shadow-[var(--shadow-float)] transition-shadow" onClick={onClick}>
      <div className="eyebrow mb-2">{label}</div>
      <div className={`text-[26px] font-semibold tracking-tight ${tone === 'error' ? 'text-[var(--color-error)]' : tone === 'warn' ? 'text-[var(--color-warning-deep)]' : ''}`}>{value}</div>
    </button>
  )
}

function Quick({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <button className="card p-4 flex items-center gap-3 hover:shadow-[var(--shadow-float)] transition-shadow text-left" onClick={onClick}>
      <span className="w-9 h-9 rounded-md flex items-center justify-center text-white" style={{ background: 'var(--color-ink)' }}><Icon name={icon} size={17} /></span>
      <span className="text-[14px] font-medium">{label}</span>
    </button>
  )
}

export function DashboardPage() {
  const toast = useToast()
  const navigate = useNavigate()
  const [s, setS] = useState<DashboardSummary | null>(null)
  const [fridge, setFridge] = useState<FridgeTodayStatus | null>(null)

  useEffect(() => {
    call('dashboard:summary', undefined).then(setS).catch((e) => toast.error(e.message))
    call('fridge:todayStatus', undefined).then(setFridge).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <Page title="Dashboard" subtitle="Today at a glance">
      {fridge && fridge.missing > 0 && (
        <button
          className="card w-full mb-4 px-5 py-3 flex items-center justify-between text-left hover:shadow-[var(--shadow-float)] transition-shadow"
          style={{ borderLeft: '3px solid var(--color-warning, #e0a800)' }}
          onClick={() => navigate('/registers/fridge')}
        >
          <span className="text-[14px]"><span className="font-semibold">Cold-chain:</span> {fridge.missing} refrigerator reading(s) due today (AM/PM).</span>
          <span className="text-[13px] text-[var(--color-link)]">Record now →</span>
        </button>
      )}
      <div className="grid grid-cols-3 gap-4 mb-6">
        <Card label="Total products" value={s ? String(s.totalProducts) : '—'} onClick={() => navigate('/products')} />
        <Card label="Stock value" value={s ? formatINR(s.totalStockValue) : '—'} onClick={() => navigate('/inventory')} />
        <Card label="Today's sales" value={s ? formatINR(s.todaysSales) : '—'} onClick={() => navigate('/invoices')} />
        <Card label="This month's sales" value={s ? formatINR(s.monthlySales) : '—'} onClick={() => navigate('/invoices')} />
        <Card label="Low stock items" value={s ? String(s.lowStockCount) : '—'} tone={s && s.lowStockCount > 0 ? 'warn' : undefined} onClick={() => navigate('/inventory?filter=low')} />
        <Card label="Expiring in 90 days" value={s ? String(s.expiringSoonCount) : '—'} tone={s && s.expiringSoonCount > 0 ? 'error' : undefined} onClick={() => navigate('/expiry')} />
      </div>

      <div className="eyebrow mb-3">Quick actions</div>
      <div className="grid grid-cols-4 gap-4">
        <Quick icon="billing" label="New sale" onClick={() => navigate('/billing')} />
        <Quick icon="purchase" label="New purchase" onClick={() => navigate('/purchases')} />
        <Quick icon="product" label="Add product" onClick={() => navigate('/products')} />
        <Quick icon="report" label="View reports" onClick={() => navigate('/reports')} />
      </div>
    </Page>
  )
}
