import { describe, it, expect } from 'vitest'
import { isAllowedExternalUrl } from '../electron/lib/externalLink'

// SEC-1: only web links and mailto may be handed to shell.openExternal.
describe('isAllowedExternalUrl — external link allowlist', () => {
  it('allows https, http and mailto', () => {
    expect(isAllowedExternalUrl('https://example.com')).toBe(true)
    expect(isAllowedExternalUrl('http://example.com/page')).toBe(true)
    expect(isAllowedExternalUrl('mailto:ops@agency.in')).toBe(true)
  })

  it('denies file, smb, and custom protocol handlers', () => {
    expect(isAllowedExternalUrl('file:///C:/Windows/System32/calc.exe')).toBe(false)
    expect(isAllowedExternalUrl('smb://attacker/share')).toBe(false)
    expect(isAllowedExternalUrl('ms-msdt:/id PCWDiagnostic')).toBe(false)
    expect(isAllowedExternalUrl('javascript:alert(1)')).toBe(false)
  })

  it('denies unparseable or empty input', () => {
    expect(isAllowedExternalUrl('not a url')).toBe(false)
    expect(isAllowedExternalUrl('')).toBe(false)
  })

  it('is case-insensitive on the protocol', () => {
    expect(isAllowedExternalUrl('HTTPS://example.com')).toBe(true)
  })
})
