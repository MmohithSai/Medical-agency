import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { UserDTO } from '@shared/dto'
import { call } from '../../lib/api'

interface AuthApi {
  user: UserDTO | null
  loading: boolean
  login: (username: string, password: string) => Promise<void>
  logout: () => Promise<void>
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>
}

const AuthContext = createContext<AuthApi | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserDTO | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    call('auth:status', undefined)
      .then((s) => setUser(s.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false))
  }, [])

  const login = useCallback(async (username: string, password: string) => {
    setUser(await call('auth:login', { username, password }))
  }, [])

  const logout = useCallback(async () => {
    await call('auth:logout', undefined)
    setUser(null)
  }, [])

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    await call('auth:changePassword', { currentPassword, newPassword })
    // Re-read session so mustChangePassword clears.
    const s = await call('auth:status', undefined)
    setUser(s.user)
  }, [])

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, changePassword }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthApi {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
