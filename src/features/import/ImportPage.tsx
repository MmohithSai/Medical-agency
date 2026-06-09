import { useState } from 'react'
import type { ImportKind, ImportPreview } from '@shared/dto'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'

const KINDS: { kind: ImportKind; label: string; hint: string }[] = [
  { kind: 'products', label: 'Products', hint: 'Product Name, Generic, HSN, GST Rate, MRP, Purchase/Selling Price, Unit, Minimum Stock' },
  { kind: 'customers', label: 'Customers', hint: 'Name, Phone, Address, GSTIN' },
  { kind: 'suppliers', label: 'Suppliers', hint: 'Name, Phone, Address, GSTIN' }
]

const dupLabel: Record<string, string> = { existing: 'Already exists', file: 'Duplicate in file', none: '' }

export function ImportPage() {
  const toast = useToast()
  const [kind, setKind] = useState<ImportKind>('products')
  const [fileName, setFileName] = useState<string | null>(null)
  const [content, setContent] = useState<string | null>(null)
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [busy, setBusy] = useState(false)

  function reset() { setFileName(null); setContent(null); setPreview(null) }

  function switchKind(k: ImportKind) { setKind(k); reset() }

  async function downloadTemplate() {
    try {
      const res = await call('import:template', { kind })
      if (res) { toast.success('Template saved'); }
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to save template') }
  }

  async function chooseFile() {
    try {
      const picked = await call('import:pickFile', undefined)
      if (!picked) return
      setFileName(picked.name); setContent(picked.content)
      const pv = await call('import:parse', { kind, content: picked.content })
      setPreview(pv)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to read file') }
  }

  async function doImport() {
    if (!content || !preview?.canImport) return
    setBusy(true)
    try {
      const res = await call('import:commit', { kind, content })
      toast.success(`Imported ${res.imported} ${kind}`)
      reset()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Import failed') }
    finally { setBusy(false) }
  }

  const cols = preview?.columns ?? []

  return (
    <Page title="Import Data" subtitle="Bulk-load products, customers and suppliers from a CSV file" actions={
      <>
        <button className="btn btn-secondary" onClick={downloadTemplate}>Download template</button>
        <button className="btn btn-primary" onClick={chooseFile}>Choose CSV…</button>
      </>
    }>
      <div className="card mb-4 p-1 inline-flex gap-1">
        {KINDS.map((k) => (
          <button
            key={k.kind}
            className={`px-3 h-8 rounded-md text-[13px] transition-colors ${kind === k.kind ? 'bg-[var(--color-ink)] text-white' : 'text-[var(--color-body)] hover:bg-[var(--color-canvas-soft)]'}`}
            onClick={() => switchKind(k.kind)}
          >{k.label}</button>
        ))}
      </div>

      <div className="card mb-4 p-4 text-[13px] text-[var(--color-mute)]">
        <div className="mb-1"><b className="text-[var(--color-body)]">Columns:</b> {KINDS.find((k) => k.kind === kind)?.hint}</div>
        Save your Excel sheet as <b>CSV</b> (File → Save As → CSV) or start from the template. Import is <b>all-or-nothing</b> — if any
        row has an error or is a duplicate, nothing is imported until you fix the file.
      </div>

      {preview && (
        <>
          <div className="grid grid-cols-4 gap-3 mb-4">
            <Stat label="Rows" value={String(preview.totalRows)} />
            <Stat label="Ready" value={String(preview.validRows)} tone="ok" />
            <Stat label="Errors" value={String(preview.errorRows)} tone={preview.errorRows ? 'bad' : undefined} />
            <Stat label="Duplicates" value={String(preview.duplicateRows)} tone={preview.duplicateRows ? 'bad' : undefined} />
          </div>

          <div className="flex items-center justify-between mb-3">
            <div className="text-[13px] text-[var(--color-mute)]">{fileName}</div>
            <div className="flex gap-2">
              <button className="btn btn-secondary" onClick={reset}>Clear</button>
              <button className="btn btn-primary" onClick={doImport} disabled={!preview.canImport || busy}>
                {preview.canImport ? `Import ${preview.totalRows} ${kind}` : 'Fix errors to import'}
              </button>
            </div>
          </div>

          <div className="card overflow-x-auto">
            <table className="w-full border-collapse">
              <thead><tr>
                <th className="th">#</th>
                {cols.map((c) => <th key={c} className="th">{c}</th>)}
                <th className="th">Status</th>
              </tr></thead>
              <tbody>
                {preview.rows.map((r) => {
                  const bad = r.errors.length > 0 || r.duplicate !== 'none'
                  return (
                    <tr key={r.rowNumber} className={bad ? 'bg-[color-mix(in_srgb,var(--color-error)_8%,transparent)]' : ''}>
                      <td className="td text-[12px] text-[var(--color-mute)]">{r.rowNumber}</td>
                      {cols.map((c, i) => {
                        const key = Object.keys(r.values)[i]
                        return <td key={c} className="td text-[13px]">{r.values[key] || '—'}</td>
                      })}
                      <td className="td text-[12px]">
                        {r.errors.length === 0 && r.duplicate === 'none' && <span className="badge badge-ok">OK</span>}
                        {r.duplicate !== 'none' && <span className="badge badge-error">{dupLabel[r.duplicate]}</span>}
                        {r.errors.length > 0 && <span className="text-[var(--color-error)]">{r.errors.join('; ')}</span>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {!preview && (
        <div className="card p-10 text-center text-[var(--color-mute)] text-[14px]">
          Choose a CSV file to preview the import.
        </div>
      )}
    </Page>
  )
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'ok' | 'bad' }) {
  const color = tone === 'ok' ? 'text-[var(--color-success,#16a34a)]' : tone === 'bad' ? 'text-[var(--color-error)]' : ''
  return (
    <div className="card p-4">
      <div className="eyebrow mb-1">{label}</div>
      <div className={`text-[20px] font-semibold ${color}`}>{value}</div>
    </div>
  )
}
