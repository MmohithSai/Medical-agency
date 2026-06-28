/**
 * SEC-1: the main window's window-open handler must not hand arbitrary URLs to the OS shell.
 * `shell.openExternal` will launch `file:`, `smb:`, and custom protocol handlers — a foothold if
 * any link or `window.open` target is ever attacker-influenced. Allow only the protocols a user
 * would legitimately follow out of an offline desktop app: web links and mailto.
 */
const ALLOWED_PROTOCOLS = new Set(['https:', 'http:', 'mailto:'])

export function isAllowedExternalUrl(url: string): boolean {
  let protocol: string
  try {
    protocol = new URL(url).protocol
  } catch {
    return false // unparseable -> never open
  }
  return ALLOWED_PROTOCOLS.has(protocol.toLowerCase())
}
