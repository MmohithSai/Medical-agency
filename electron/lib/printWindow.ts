import type { BrowserWindow } from 'electron' // type-only — erased at runtime, no Electron dependency

// H6: hidden BrowserWindows used to render invoice PDFs and register/report exports must be
// hardened consistently with the main window, even though they only ever load locally-generated,
// HTML-escaped `data:` URLs. Offscreen + no Node + sandboxed + context-isolated, and all
// navigation / new-window attempts denied.
export const HARDENED_PRINT_WEBPREFERENCES = {
  offscreen: true,
  sandbox: true,
  nodeIntegration: false,
  contextIsolation: true
} as const

/** Deny navigation and window.open on a print/export window (it renders trusted local content only). */
export function hardenPrintWindow(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
}
