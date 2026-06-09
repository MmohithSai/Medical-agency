import { useCallback, useEffect, useState } from 'react'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'
import { Icon } from '../../components/Icon'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'

interface BackupFile { path: string; createdAt: string; sizeBytes: number }

function fmtSize(b: number): string {
  if (b < 1024) return `${b} B`
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`
  return `${(b / 1024 / 1024).toFixed(1)} MB`
}

export function BackupPage() {
  const toast = useToast()
  const [rows, setRows] = useState<BackupFile[]>([])
  const [busy, setBusy] = useState(false)
  const [restoring, setRestoring] = useState<string | null>(null)
  const [restoreBusy, setRestoreBusy] = useState(false)

  const load = useCallback(async () => {
    try { setRows(await call('backup:list', undefined)) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to load') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { load() }, [load])

  async function createNow() {
    setBusy(true)
    try { await call('backup:create', undefined); toast.success('Backup created'); await load() }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Backup failed') }
    finally { setBusy(false) }
  }

  async function doRestore(path: string) {
    setRestoreBusy(true)
    try {
      await call('backup:restore', { path })
      toast.success('Backup restored. Please restart the app for a clean state.')
      setRestoring(null)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Restore failed') }
    finally { setRestoreBusy(false) }
  }

  return (
    <Page title="Backup & restore" subtitle="Automatic daily backups + manual snapshots (kept locally)"
      actions={<button className="btn btn-primary" onClick={createNow} disabled={busy}><Icon name="backup" size={15} /> {busy ? 'Creating…' : 'Create backup now'}</button>}>
      <div className="card p-4 mb-4 text-[13px] text-[var(--color-body)]">
        Backups are ZIP snapshots of the SQLite database stored in your user data folder. A backup is
        created automatically once per day on launch. Restoring overwrites the current database.
      </div>
      <div className="card overflow-hidden">
        <table className="w-full border-collapse">
          <thead><tr><th className="th">Backup</th><th className="th">Created</th><th className="th text-right">Size</th><th className="th"></th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td className="td text-[var(--color-mute)] py-8 text-center" colSpan={4}>No backups yet.</td></tr>}
            {rows.map((b) => (
              <tr key={b.path} className="hover:bg-[var(--color-canvas-soft)]">
                <td className="td font-mono text-[12px]">{b.path.split(/[\\/]/).pop()}</td>
                <td className="td text-[13px]">{new Date(b.createdAt).toLocaleString('en-IN')}</td>
                <td className="td text-right text-[var(--color-body)]">{fmtSize(b.sizeBytes)}</td>
                <td className="td text-right"><button className="btn btn-ghost h-7 px-2 text-[13px]" onClick={() => setRestoring(b.path)}>Restore</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ConfirmDialog open={!!restoring} title="Restore this backup?" message="This overwrites the current database with the selected backup. Any data added since then will be lost." confirmLabel="Restore" danger busy={restoreBusy} onConfirm={() => restoring && doRestore(restoring)} onCancel={() => setRestoring(null)} />
    </Page>
  )
}
