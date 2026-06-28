import { describe, it, expect } from 'vitest'
import { LoginThrottle } from '../electron/lib/loginThrottle'

// SEC-3: failed logins are throttled with a temporary lockout; success resets.
describe('LoginThrottle', () => {
  const cfg = { maxFailures: 3, lockoutMs: 10_000 }

  it('does not lock before the failure threshold', () => {
    const t = new LoginThrottle(cfg, () => 0)
    t.recordFailure('admin')
    t.recordFailure('admin')
    expect(t.lockedForMs('admin')).toBe(0)
  })

  it('locks once the threshold is hit and reports remaining time', () => {
    let clock = 0
    const t = new LoginThrottle(cfg, () => clock)
    t.recordFailure('admin')
    t.recordFailure('admin')
    t.recordFailure('admin') // 3rd failure -> locked
    expect(t.lockedForMs('admin')).toBe(10_000)
    clock = 4000
    expect(t.lockedForMs('admin')).toBe(6000)
  })

  it('unlocks after the lockout window elapses', () => {
    let clock = 0
    const t = new LoginThrottle(cfg, () => clock)
    t.recordFailure('admin')
    t.recordFailure('admin')
    t.recordFailure('admin')
    clock = 10_001
    expect(t.lockedForMs('admin')).toBe(0)
  })

  it('a successful login clears the counter', () => {
    const t = new LoginThrottle(cfg, () => 0)
    t.recordFailure('admin')
    t.recordFailure('admin')
    t.recordSuccess('admin')
    t.recordFailure('admin') // counter restarted from zero
    expect(t.lockedForMs('admin')).toBe(0)
  })

  it('tracks usernames independently', () => {
    const t = new LoginThrottle(cfg, () => 0)
    t.recordFailure('admin')
    t.recordFailure('admin')
    t.recordFailure('admin') // admin locked
    expect(t.lockedForMs('admin')).toBe(10_000)
    expect(t.lockedForMs('worker')).toBe(0)
  })
})
