import { describe, it, expect } from 'vitest'
import { bootstrapAdminLogLine } from '../electron/lib/authLog'

// SEC-2: the admin bootstrap log line must never carry the seed password.
describe('bootstrapAdminLogLine — no credential leakage', () => {
  it('includes the username and a change-password notice', () => {
    const line = bootstrapAdminLogLine('admin')
    expect(line).toContain('admin')
    expect(line.toLowerCase()).toContain('must change password')
  })

  it('cannot contain the default seed password (builder never receives it)', () => {
    const line = bootstrapAdminLogLine('admin')
    expect(line).not.toContain('admin123')
  })

  it('does not echo any value other than the username it is given', () => {
    const line = bootstrapAdminLogLine('operator-x')
    // Only the supplied username should be interpolated; no secret-shaped tokens.
    expect(line).toContain('operator-x')
    expect(line).not.toMatch(/password\s*[:=]\s*\S+/i) // no "password: <value>" form
  })
})
