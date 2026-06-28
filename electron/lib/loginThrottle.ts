/**
 * SEC-3: throttle repeated failed logins so a left-open terminal can't be brute-forced.
 * In-memory, per-username; resets on app restart (acceptable for an offline single-process
 * desktop app). After `maxFailures` wrong passwords the account is locked for `lockoutMs`.
 * A correct login clears the counter immediately.
 *
 * Pure and injectable (`now`) so it is deterministically testable without timers.
 */
export interface ThrottleConfig {
  maxFailures: number
  lockoutMs: number
}

export const DEFAULT_THROTTLE: ThrottleConfig = { maxFailures: 5, lockoutMs: 60_000 }

interface ThrottleState {
  failures: number
  lockedUntil: number
}

export class LoginThrottle {
  private readonly state = new Map<string, ThrottleState>()

  constructor(
    private readonly cfg: ThrottleConfig = DEFAULT_THROTTLE,
    private readonly now: () => number = () => Date.now()
  ) {}

  /** Remaining lock time in ms (> 0 means currently locked out). */
  lockedForMs(username: string): number {
    const s = this.state.get(username)
    if (!s) return 0
    const remaining = s.lockedUntil - this.now()
    return remaining > 0 ? remaining : 0
  }

  /** Record a failed attempt; locks the account once the threshold is reached. */
  recordFailure(username: string): void {
    const s = this.state.get(username) ?? { failures: 0, lockedUntil: 0 }
    s.failures += 1
    if (s.failures >= this.cfg.maxFailures) {
      s.lockedUntil = this.now() + this.cfg.lockoutMs
      s.failures = 0 // start a fresh window after the lockout is applied
    }
    this.state.set(username, s)
  }

  /** Clear all throttle state for a user after a successful login. */
  recordSuccess(username: string): void {
    this.state.delete(username)
  }
}
