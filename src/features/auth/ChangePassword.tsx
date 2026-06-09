import { useState } from 'react'
import { Icon } from '../../components/Icon'
import { Modal } from '../../components/ui/Modal'
import { useToast } from '../../lib/toast'
import { useAuth } from './AuthProvider'

function useChangePasswordForm(onDone: () => void) {
  const { changePassword } = useAuth()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit() {
    setError('')
    if (newPassword.length < 6) return setError('New password must be at least 6 characters')
    if (newPassword !== confirm) return setError('New password and confirmation do not match')
    setBusy(true)
    try {
      await changePassword(currentPassword, newPassword)
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change password')
    } finally {
      setBusy(false)
    }
  }

  return {
    currentPassword, setCurrentPassword,
    newPassword, setNewPassword,
    confirm, setConfirm,
    busy, error, submit
  }
}

function Fields(f: ReturnType<typeof useChangePasswordForm>) {
  return (
    <div className="space-y-3">
      <label className="block">
        <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Current password</span>
        <input className="input" type="password" value={f.currentPassword} onChange={(e) => f.setCurrentPassword(e.target.value)} autoComplete="current-password" />
      </label>
      <label className="block">
        <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">New password</span>
        <input className="input" type="password" value={f.newPassword} onChange={(e) => f.setNewPassword(e.target.value)} autoComplete="new-password" />
      </label>
      <label className="block">
        <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Confirm new password</span>
        <input className="input" type="password" value={f.confirm} onChange={(e) => f.setConfirm(e.target.value)} autoComplete="new-password" />
      </label>
      {f.error && (
        <div className="text-[12px] px-3 py-2 rounded-md" style={{ background: 'var(--color-error-soft, #fdecec)', color: 'var(--color-error)' }}>
          {f.error}
        </div>
      )}
    </div>
  )
}

/** Forced, full-screen change-password gate shown when the account has mustChangePassword. */
export function ForcedChangePasswordScreen() {
  const f = useChangePasswordForm(() => { /* gate re-renders once mustChangePassword clears */ })
  return (
    <div className="h-full flex items-center justify-center" style={{ background: 'var(--color-canvas-soft)' }}>
      <div className="card p-7 w-[380px]" style={{ boxShadow: 'var(--shadow-float)' }}>
        <div className="flex items-center gap-2.5 mb-2">
          <div className="w-9 h-9 rounded-md flex items-center justify-center text-white" style={{ background: 'var(--color-ink)' }}>
            <Icon name="settings" size={18} />
          </div>
          <div className="leading-tight">
            <div className="text-[15px] font-semibold">Set a new password</div>
            <div className="eyebrow">Required before you continue</div>
          </div>
        </div>
        <p className="text-[12px] text-[var(--color-mute)] mb-4">
          You're signed in with the default password. Choose a new one to secure the agency records.
        </p>
        <Fields {...f} />
        <button className="btn btn-primary w-full justify-center mt-4" onClick={f.submit} disabled={f.busy}>
          {f.busy ? 'Saving…' : 'Set password & continue'}
        </button>
      </div>
    </div>
  )
}

/** Voluntary change-password modal, opened from the app shell. */
export function ChangePasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast()
  const f = useChangePasswordForm(() => {
    toast.success('Password changed')
    onClose()
  })
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Change password"
      width={400}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose} disabled={f.busy}>Cancel</button>
          <button className="btn btn-primary" onClick={f.submit} disabled={f.busy}>{f.busy ? 'Saving…' : 'Change password'}</button>
        </>
      }
    >
      <Fields {...f} />
    </Modal>
  )
}
