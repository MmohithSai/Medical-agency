import { describe, it, expect } from 'vitest'
import { resolve } from 'node:path'
import { isSelfTestUserDataIsolated } from '../electron/lib/selftestGuard'

// C1: the self-test must only run against a disposable userData, never the live profile DB.
describe('self-test userData isolation guard', () => {
  it('allows when expected and actual userData are the same path', () => {
    const p = resolve('/tmp/medagency-selftest-abc')
    expect(isSelfTestUserDataIsolated(p, p)).toBe(true)
  })

  it('normalizes paths before comparing (trailing slash / separators)', () => {
    expect(isSelfTestUserDataIsolated('/tmp/x/y/..', '/tmp/x')).toBe(true)
  })

  it('rejects when the active userData differs from the disposable one (live DB)', () => {
    expect(
      isSelfTestUserDataIsolated('/tmp/medagency-selftest-abc', '/Users/op/AppData/Roaming/medical-agency')
    ).toBe(false)
  })

  it('rejects when the disposable userData env var is missing', () => {
    expect(isSelfTestUserDataIsolated(undefined, '/Users/op/AppData/Roaming/medical-agency')).toBe(false)
  })

  it('rejects when the active userData is unknown', () => {
    expect(isSelfTestUserDataIsolated('/tmp/medagency-selftest-abc', undefined)).toBe(false)
  })
})
