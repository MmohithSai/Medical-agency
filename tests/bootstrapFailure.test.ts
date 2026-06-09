import { describe, it, expect } from 'vitest'
import { BOOTSTRAP_FAILURE_TITLE, bootstrapFailureMessage } from '../electron/lib/bootstrapFailure'

// H3: bootstrap failure must produce a clear operator-facing message (then the app quits).
describe('bootstrap failure messaging (H3)', () => {
  it('has a clear fatal title', () => {
    expect(BOOTSTRAP_FAILURE_TITLE).toMatch(/could not start/i)
  })

  it('includes the underlying error detail and reassures data is unchanged', () => {
    const msg = bootstrapFailureMessage(new Error('migration 20260609 failed: disk I/O error'))
    expect(msg).toContain('migration 20260609 failed: disk I/O error')
    expect(msg).toMatch(/data has not been changed/i)
    expect(msg).toMatch(/restore from a recent backup/i)
  })

  it('handles non-Error throwables', () => {
    expect(bootstrapFailureMessage('boom')).toContain('boom')
    expect(bootstrapFailureMessage(undefined)).toContain('undefined')
  })
})
