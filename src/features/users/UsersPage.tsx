import { useCallback, useEffect, useState } from 'react'
import type { UserDTO } from '@shared/dto'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'
import { useAuth } from '../auth/AuthProvider'
import { UserModal, ResetPasswordModal, ROLE_LABEL } from './UserModal'

const fmtDate = (s: string | null) => (s ? new Date(s).toLocaleString('en-IN') : '—')

export function UsersPage() {
  const toast = useToast()
  const { user: me } = useAuth()
  const [rows, setRows] = useState<UserDTO[]>([])
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<UserDTO | null>(null)
  const [resetting, setResetting] = useState<UserDTO | null>(null)

  const load = useCallback(async () => {
    try { setRows(await call('user:list', undefined)) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to load users') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => { load() }, [load])

  async function toggleActive(u: UserDTO) {
    try {
      await call('user:update', { id: u.id, isActive: !u.isActive })
      toast.success(u.isActive ? `${u.username} disabled` : `${u.username} enabled`)
      load()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to update user') }
  }

  return (
    <Page title="Users" subtitle="Staff logins & roles" actions={
      <button className="btn btn-primary" onClick={() => { setEditing(null); setModalOpen(true) }}>Add user</button>
    }>
      <div className="card mb-4 p-4 text-[13px] text-[var(--color-mute)]">
        <b className="text-[var(--color-body)]">Administrators</b> have full access. <b className="text-[var(--color-body)]">Workers</b> can
        bill sales, view the catalogue, run deliveries/complaints/missed-sales, and record fridge temperatures — but cannot cancel invoices,
        manage purchases/products, access finance or reports, change settings, or manage users. Users are never deleted — disable them instead.
      </div>

      <div className="card overflow-hidden">
        <table className="w-full border-collapse">
          <thead><tr>
            <th className="th">Username</th><th className="th">Role</th><th className="th">Status</th>
            <th className="th">Last login</th><th className="th">Created</th><th className="th"></th>
          </tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td className="td text-[var(--color-mute)] py-8 text-center" colSpan={6}>No users.</td></tr>}
            {rows.map((u) => (
              <tr key={u.id} className="hover:bg-[var(--color-canvas-soft)]">
                <td className="td font-medium">
                  {u.username}
                  {me?.id === u.id && <span className="ml-1.5 text-[10px] text-[var(--color-mute)] uppercase tracking-wide">you</span>}
                  {u.mustChangePassword && <span className="ml-1.5 text-[10px] text-[var(--color-mute)] uppercase tracking-wide">must reset</span>}
                </td>
                <td className="td">{ROLE_LABEL[u.role]}</td>
                <td className="td"><span className={u.isActive ? 'badge badge-ok' : 'badge badge-error'}>{u.isActive ? 'Active' : 'Disabled'}</span></td>
                <td className="td text-[13px]">{fmtDate(u.lastLoginAt)}</td>
                <td className="td text-[13px]">{fmtDate(u.createdAt)}</td>
                <td className="td text-right whitespace-nowrap">
                  <button className="text-[12px] text-[var(--color-mute)] hover:text-[var(--color-ink)] mr-3" onClick={() => { setEditing(u); setModalOpen(true) }}>Edit</button>
                  <button className="text-[12px] text-[var(--color-mute)] hover:text-[var(--color-ink)] mr-3" onClick={() => setResetting(u)}>Reset password</button>
                  <button className="text-[12px] text-[var(--color-mute)] hover:text-[var(--color-ink)]" onClick={() => toggleActive(u)}>{u.isActive ? 'Disable' : 'Enable'}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <UserModal open={modalOpen} editing={editing} onClose={() => setModalOpen(false)} onDone={() => { setModalOpen(false); load() }} />
      <ResetPasswordModal user={resetting} onClose={() => setResetting(null)} onDone={() => { setResetting(null); load() }} />
    </Page>
  )
}
