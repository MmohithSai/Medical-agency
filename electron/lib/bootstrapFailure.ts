// H3: a failed bootstrap (migrations / DB connect / settings / reconcile / IPC wiring) leaves the
// app half-initialised. It must be treated as fatal — show a clear message and quit, never open
// the normal renderer against a broken state. This pure helper builds the operator-facing message
// so it can be unit-tested without booting Electron.

export const BOOTSTRAP_FAILURE_TITLE = 'Medical Agency could not start'

export function bootstrapFailureMessage(err: unknown): string {
  const detail = err instanceof Error ? err.message : String(err)
  return (
    'The application failed to initialise and will close to protect your data.\n\n' +
    `Details: ${detail}\n\n` +
    'Your data has not been changed. Please restart the app. If this keeps happening, ' +
    'restore from a recent backup or contact support.'
  )
}
