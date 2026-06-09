import { useState } from 'react'
import { Icon } from '../../components/Icon'
import { useAuth } from './AuthProvider'

/** Full-screen login gate. Blocks the entire app until authenticated. */
export function LoginScreen() {
  const { login } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await login(username.trim(), password)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="h-full flex items-center justify-center" style={{ background: 'var(--color-canvas-soft)' }}>
      <form onSubmit={submit} className="card p-7 w-[360px]" style={{ boxShadow: 'var(--shadow-float)' }}>
        <div className="flex items-center gap-2.5 mb-5">
          <div className="w-9 h-9 rounded-md flex items-center justify-center text-white" style={{ background: 'var(--color-ink)' }}>
            <Icon name="pill" size={18} />
          </div>
          <div className="leading-tight">
            <div className="text-[15px] font-semibold">Medical Agency</div>
            <div className="eyebrow">Sign in to continue</div>
          </div>
        </div>

        <label className="block mb-3">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Username</span>
          <input
            className="input"
            autoFocus
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
          />
        </label>
        <label className="block mb-4">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Password</span>
          <input
            className="input"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </label>

        {error && (
          <div className="text-[12px] mb-3 px-3 py-2 rounded-md" style={{ background: 'var(--color-error-soft, #fdecec)', color: 'var(--color-error)' }}>
            {error}
          </div>
        )}

        <button type="submit" className="btn btn-primary w-full justify-center" disabled={busy || !username || !password}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </div>
  )
}
