import { describe, it, expect, vi } from 'vitest'
import { HARDENED_PRINT_WEBPREFERENCES, hardenPrintWindow } from '../electron/lib/printWindow'
import type { BrowserWindow } from 'electron'

// H6: hidden PDF/export windows must be hardened and must block navigation + new windows.
describe('hardened print window (H6)', () => {
  it('sets the locked-down webPreferences', () => {
    expect(HARDENED_PRINT_WEBPREFERENCES).toEqual({
      offscreen: true,
      sandbox: true,
      nodeIntegration: false,
      contextIsolation: true
    })
  })

  it('denies window.open and prevents navigation', () => {
    let openHandler: (() => { action: string }) | null = null
    const navListeners: ((e: { preventDefault: () => void }) => void)[] = []
    const fakeWin = {
      webContents: {
        setWindowOpenHandler: (fn: () => { action: string }) => {
          openHandler = fn
        },
        on: (event: string, fn: (e: { preventDefault: () => void }) => void) => {
          if (event === 'will-navigate') navListeners.push(fn)
        }
      }
    } as unknown as BrowserWindow

    hardenPrintWindow(fakeWin)

    expect(openHandler).not.toBeNull()
    expect(openHandler!()).toEqual({ action: 'deny' })

    expect(navListeners).toHaveLength(1)
    const preventDefault = vi.fn()
    navListeners[0]({ preventDefault })
    expect(preventDefault).toHaveBeenCalledOnce()
  })
})
