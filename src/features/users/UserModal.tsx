import { useEffect, useState } from 'react'
import type { UserDTO } from '@shared/dto'
import { USER_ROLES, type UserRole } from '@shared/enums'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { Modal } from '../../components/ui/Modal'

export const ROLE_LABEL: Record<UserRole, string> = { ADMIN: 'Administrator', WORKER: 'Worker' }

/** Create a new user, or edit an existing one (username / role / active / force-password-change). */
export function UserModal({
  open,
  editing,
  onClose,
  onDone
}: {
  open: boolean
  editing: UserDTO | null
  onClose: () => void
  onDone: () => void
}) {
  const toast = useToast()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<UserRole>('WORKER')
  const [isActive, setIsActive] = useState(true)
  const [mustChange, setMustChange] = useState(true)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setUsername(editing?.username ?? '')
    setPassword('')
    setRole(editing?.role ?? 'WORKER')
    setIsActive(editing?.isActive ?? true)
    setMustChange(editing?.mustChangePassword ?? true)
  }, [open, editing])

  async function save() {
    setBusy(true)
    try {
      if (editing) {
        await call('user:update', { id: editing.id, username: username.trim(), role, isActive, mustChangePassword: mustChange })
        toast.success('User updated')
      } else {
        await call('user:create', { username: username.trim(), password, role, mustChangePassword: mustChange })
        toast.success('User created')
      }
      onDone()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to save user')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? `Edit ${editing.username}` : 'Add user'}
      subtitle={editing ? 'Update role, status, or password policy' : 'Create a new staff login'}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" onClick={save} disabled={busy}>{editing ? 'Save changes' : 'Create user'}</button>
        </>
      }
    >
      <div className="space-y-3">
        <label className="block">
          <span className="block text-[11px] text-[var(--color-mute)] mb-1">Username</span>
          <input className="input h-9" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="e.g. counter1" />
        </label>

        {!editing && (
          <label className="block">
            <span className="block text-[11px] text-[var(--color-mute)] mb-1">Temporary password</span>
            <input className="input h-9" type="text" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" />
          </label>
        )}

        <label className="block">
          <span className="block text-[11px] text-[var(--color-mute)] mb-1">Role</span>
          <select className="input h-9" value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
            {USER_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </select>
        </label>

        {editing && (
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            Active (can sign in)
          </label>
        )}

        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={mustChange} onChange={(e) => setMustChange(e.target.checked)} />
          Require password change at next sign-in
        </label>
      </div>
    </Modal>
  )
}

/** Reset another user's password (admin action). */
export function ResetPasswordModal({
  user,
  onClose,
  onDone
}: {
  user: UserDTO | null
  onClose: () => void
  onDone: () => void
}) {
  const toast = useToast()
  const [newPassword, setNewPassword] = useState('')
  const [mustChange, setMustChange] = useState(true)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (user) { setNewPassword(''); setMustChange(true) }
  }, [user])

  async function save() {
    if (!user) return
    setBusy(true)
    try {
      await call('user:resetPassword', { id: user.id, newPassword, mustChangePassword: mustChange })
      toast.success(`Password reset for ${user.username}`)
      onDone()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to reset password')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={!!user}
      onClose={onClose}
      title={user ? `Reset password — ${user.username}` : ''}
      subtitle="Set a temporary password for this user"
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" onClick={save} disabled={busy}>Reset password</button>
        </>
      }
    >
      <div className="space-y-3">
        <label className="block">
          <span className="block text-[11px] text-[var(--color-mute)] mb-1">New password</span>
          <input className="input h-9" type="text" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="At least 6 characters" />
        </label>
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={mustChange} onChange={(e) => setMustChange(e.target.checked)} />
          Require password change at next sign-in
        </label>
      </div>
    </Modal>
  )
}
