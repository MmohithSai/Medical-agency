import { useCallback, useEffect, useState } from 'react'
import type { SecurityEventDTO } from '@shared/dto'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'

const fmt = (s: string) => new Date(s).toLocaleString('en-IN')

// Human labels for the security event vocabulary (SEC-4).
const ACTION_LABEL: Record<string, string> = {
  LOGIN_SUCCESS: 'Login',
  LOGIN_FAILED: 'Login failed',
  LOGIN_LOCKED: 'Login locked out',
  LOGOUT: 'Logout',
  PASSWORD_CHANGED: 'Password changed',
  USER_CREATED: 'User created',
  USER_DISABLED: 'User disabled',
  USER_ENABLED: 'User enabled',
  USER_ROLE_CHANGED: 'Role changed',
  USER_PASSWORD_RESET: 'Password reset',
  BACKUP_CREATED: 'Backup created',
  BACKUP_RESTORED: 'Backup restored',
  SETTINGS_CHANGED: 'Settings changed'
}

const isAlert = (a: string) => a === 'LOGIN_FAILED' || a === 'LOGIN_LOCKED'

export function SecurityLogPage() {
  const toast = useToast()
  const [rows, setRows] = useState<SecurityEventDTO[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setRows(await call('security:list', { limit: 500 }))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to load security log')
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    load()
  }, [load])

  return (
    <Page
      title="Security Log"
      subtitle="Append-only record of sign-ins, user changes, backups and settings"
      actions={<button className="btn btn-secondary" onClick={load} disabled={loading}>Refresh</button>}
    >
      <div className="card overflow-hidden">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className="th">When</th>
              <th className="th">Event</th>
              <th className="th">User</th>
              <th className="th">Detail</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td className="td text-[var(--color-mute)] py-8 text-center" colSpan={4}>
                  {loading ? 'Loading…' : 'No security events recorded yet.'}
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} className={isAlert(r.action) ? 'bg-[var(--color-error-soft,#fdecec)]' : ''}>
                <td className="td text-[13px] whitespace-nowrap">{fmt(r.createdAt)}</td>
                <td className="td">
                  {isAlert(r.action)
                    ? <span className="badge badge-error">{ACTION_LABEL[r.action] ?? r.action}</span>
                    : <span className="badge badge-ok">{ACTION_LABEL[r.action] ?? r.action}</span>}
                </td>
                <td className="td text-[13px]">{r.username || '—'}</td>
                <td className="td text-[13px] text-[var(--color-mute)]">{r.detail || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-[var(--color-mute)] mt-3">
        Append-only forensic trail. Rows are never edited or deleted. Failed logins and lockouts are highlighted.
      </p>
    </Page>
  )
}
