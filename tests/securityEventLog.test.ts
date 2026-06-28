import { describe, it, expect } from 'vitest'
import { buildSecurityEvent, SECURITY_ACTIONS } from '../electron/lib/securityEvents'

// SEC-4: event normalization is pure and secret-free. Row-level append-only behavior
// (one row per action, never updated/deleted) is exercised in the in-Electron self-test
// against a real disposable DB.
describe('buildSecurityEvent — normalization', () => {
  it('defaults userId to null and strings to empty', () => {
    const row = buildSecurityEvent({ action: 'LOGIN_FAILED' })
    expect(row).toEqual({ action: 'LOGIN_FAILED', userId: null, username: '', detail: '' })
  })

  it('keeps supplied actor/target fields', () => {
    const row = buildSecurityEvent({ action: 'USER_DISABLED', userId: 'u1', username: 'admin', detail: 'target=bob' })
    expect(row.userId).toBe('u1')
    expect(row.username).toBe('admin')
    expect(row.detail).toBe('target=bob')
  })

  it('bounds detail and username length (defense against log flooding)', () => {
    const row = buildSecurityEvent({ action: 'SETTINGS_CHANGED', username: 'x'.repeat(500), detail: 'y'.repeat(5000) })
    expect(row.username.length).toBeLessThanOrEqual(120)
    expect(row.detail.length).toBeLessThanOrEqual(500)
  })

  it('exposes a stable, non-empty action vocabulary covering auth, user mgmt, backup, settings', () => {
    expect(SECURITY_ACTIONS).toContain('LOGIN_SUCCESS')
    expect(SECURITY_ACTIONS).toContain('LOGIN_FAILED')
    expect(SECURITY_ACTIONS).toContain('USER_ROLE_CHANGED')
    expect(SECURITY_ACTIONS).toContain('BACKUP_RESTORED')
    expect(SECURITY_ACTIONS).toContain('SETTINGS_CHANGED')
    expect(new Set(SECURITY_ACTIONS).size).toBe(SECURITY_ACTIONS.length) // no duplicates
  })
})
