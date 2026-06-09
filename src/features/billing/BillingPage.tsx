import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { CustomerDTO, ProductDTO, InvoiceDTO, SaleInput, H1CaptureInput } from '@shared/dto'
import { PAYMENT_MODES, type PaymentMode } from '@shared/enums'
import { formatINR, amountInWords, round2 } from '@shared/money'
import { call, ApiError } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { Page } from '../../components/AppShell'
import { Icon } from '../../components/Icon'
import { H1CaptureModal } from '../h1/H1CaptureModal'

interface Line { productId: string; quantity: number; sellingPrice: number; discountPercent: number }

export function BillingPage() {
  const toast = useToast()
  const navigate = useNavigate()
  const [customers, setCustomers] = useState<CustomerDTO[]>([])
  const [products, setProducts] = useState<ProductDTO[]>([])
  const [customerId, setCustomerId] = useState('')
  const [lines, setLines] = useState<Line[]>([])
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('CASH')
  const [amountReceived, setAmountReceived] = useState(0)
  const [h1Captures, setH1Captures] = useState<Record<string, H1CaptureInput>>({})
  const [h1ModalProduct, setH1ModalProduct] = useState<ProductDTO | null>(null)
  const [preview, setPreview] = useState<InvoiceDTO | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    Promise.all([call('customer:list', undefined), call('product:list', { onlyActive: true })])
      .then(([c, p]) => { setCustomers(c); setProducts(p) })
      .catch((e) => toast.error(e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])

  // Schedule H1 products currently on the bill that need a mandatory prescription capture.
  const h1ProductIds = useMemo(() => {
    const ids = new Set<string>()
    for (const l of lines) { const p = productById.get(l.productId); if (p?.isScheduleH1) ids.add(p.id) }
    return [...ids]
  }, [lines, productById])
  const isCaptureComplete = (c?: H1CaptureInput) => !!(c && c.patientName.trim() && c.prescriberName.trim())
  const missingH1 = h1ProductIds.filter((id) => !isCaptureComplete(h1Captures[id]))

  const addLine = () => {
    const first = products.find((p) => !lines.some((l) => l.productId === p.id))
    if (!first) { toast.info('All products already added'); return }
    setLines((ls) => [...ls, { productId: first.id, quantity: 1, sellingPrice: first.sellingPrice, discountPercent: 0 }])
  }
  const updateLine = (i: number, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)))
  const removeLine = (i: number) => setLines((ls) => ls.filter((_, idx) => idx !== i))

  const buildInput = useCallback((): SaleInput | null => {
    if (!customerId || lines.length === 0) return null
    if (lines.some((l) => !l.productId || l.quantity <= 0)) return null
    return {
      customerId,
      paymentMode,
      amountReceived: paymentMode === 'MIXED' ? amountReceived : 0,
      lineItems: lines.map((l) => ({ productId: l.productId, quantity: l.quantity, sellingPrice: l.sellingPrice, discountPercent: l.discountPercent || 0 })),
      h1Entries: h1ProductIds.map((id) => h1Captures[id]).filter(Boolean) as H1CaptureInput[]
    }
  }, [customerId, lines, paymentMode, amountReceived, h1ProductIds, h1Captures])

  useEffect(() => {
    const input = buildInput()
    if (!input) { setPreview(null); setPreviewError(null); return }
    let cancelled = false
    const t = setTimeout(async () => {
      try {
        const inv = await call('sale:preview', input)
        if (!cancelled) { setPreview(inv); setPreviewError(null) }
      } catch (e) {
        if (!cancelled) { setPreview(null); setPreviewError(e instanceof ApiError ? e.message : 'Preview failed') }
      }
    }, 220)
    return () => { cancelled = true; clearTimeout(t) }
  }, [buildInput])

  async function save() {
    const input = buildInput()
    if (!input) { toast.error('Select a customer and add at least one line'); return }
    if (missingH1.length > 0) {
      const names = missingH1.map((id) => productById.get(id)?.productName ?? 'product').join(', ')
      toast.error(`Schedule H1 details required before saving: ${names}`)
      return
    }
    setSaving(true)
    try {
      const inv = await call('sale:create', input)
      toast.success(`Invoice ${inv.invoiceNumber} created`)
      navigate(`/invoices?focus=${inv.id}`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to save sale')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Page title="New Sale" subtitle="FEFO batch allocation · per-line GST" actions={
      <button className="btn btn-primary" onClick={save} disabled={saving || !preview || missingH1.length > 0}>{saving ? 'Saving…' : 'Save & generate invoice'}</button>
    }>
      <div className="grid grid-cols-[1fr_360px] gap-6 items-start">
        <div className="space-y-4">
          <div className="card p-4">
            <label className="block max-w-sm">
              <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Customer *</span>
              <select className="input" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                <option value="">Select customer…</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.customerType}</option>)}
              </select>
            </label>
          </div>

          <div className="card overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b" style={{ borderColor: 'var(--color-hairline)' }}>
              <div className="eyebrow">Line items</div>
              <button className="btn btn-secondary h-8" onClick={addLine}><Icon name="plus" size={14} /> Add line</button>
            </div>
            <table className="w-full border-collapse">
              <thead><tr><th className="th">Product</th><th className="th text-right">Stock</th><th className="th text-right">Qty</th><th className="th text-right">Rate ₹</th><th className="th text-right">Disc %</th><th className="th"></th></tr></thead>
              <tbody>
                {lines.length === 0 && <tr><td className="td text-[var(--color-mute)] py-8 text-center" colSpan={6}>No lines yet. Click “Add line”.</td></tr>}
                {lines.map((l, i) => {
                  const p = productById.get(l.productId)
                  return (
                    <tr key={i}>
                      <td className="td" style={{ minWidth: 220 }}>
                        <select className="input h-9" value={l.productId} onChange={(e) => { const np = productById.get(e.target.value); updateLine(i, { productId: e.target.value, sellingPrice: np?.sellingPrice ?? l.sellingPrice }) }}>
                          {products.map((pr) => <option key={pr.id} value={pr.id}>{pr.productName}</option>)}
                        </select>
                      </td>
                      <td className="td text-right text-[13px]">{p ? `${p.currentStock}` : '—'}</td>
                      <td className="td text-right"><input className="input h-9 w-20 text-right" type="number" min={1} value={l.quantity} onChange={(e) => updateLine(i, { quantity: Number(e.target.value) })} /></td>
                      <td className="td text-right"><input className="input h-9 w-24 text-right" type="number" min={0} step="0.01" value={l.sellingPrice} onChange={(e) => updateLine(i, { sellingPrice: Number(e.target.value) })} /></td>
                      <td className="td text-right"><input className="input h-9 w-20 text-right" type="number" min={0} max={100} step="0.01" value={l.discountPercent} onChange={(e) => updateLine(i, { discountPercent: Number(e.target.value) })} /></td>
                      <td className="td text-right"><button className="btn btn-ghost h-7 px-2 text-[var(--color-error)]" onClick={() => removeLine(i)}>✕</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {h1ProductIds.length > 0 && (
            <div className="card overflow-hidden" style={{ borderColor: 'var(--color-warning, #e0a800)' }}>
              <div className="px-4 py-3 border-b flex items-center justify-between" style={{ borderColor: 'var(--color-hairline)' }}>
                <div className="eyebrow">Schedule H1 — prescription required</div>
                <span className="text-[12px] text-[var(--color-mute)]">Statutory register · recorded at sale</span>
              </div>
              <div className="divide-y" style={{ borderColor: 'var(--color-hairline)' }}>
                {h1ProductIds.map((id) => {
                  const p = productById.get(id)
                  const done = isCaptureComplete(h1Captures[id])
                  return (
                    <div key={id} className="flex items-center justify-between px-4 py-2.5">
                      <div className="text-[14px]">
                        {p?.productName}
                        {done && <span className="text-[12px] text-[var(--color-mute)] ml-2">· {h1Captures[id].patientName} / Dr {h1Captures[id].prescriberName}</span>}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={done ? 'badge badge-ok' : 'badge badge-error'}>{done ? 'Captured' : 'Required'}</span>
                        <button className="btn btn-secondary h-7" onClick={() => p && setH1ModalProduct(p)}>{done ? 'Edit' : 'Add details'}</button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {preview && preview.lineItems.length > 0 && (
            <div className="card overflow-hidden">
              <div className="px-4 py-3 border-b eyebrow" style={{ borderColor: 'var(--color-hairline)' }}>Batch allocation (FEFO)</div>
              <table className="w-full border-collapse">
                <thead><tr><th className="th">Product</th><th className="th">Batch</th><th className="th">Expiry</th><th className="th text-right">Qty</th><th className="th text-right">Disc%</th><th className="th text-right">GST</th><th className="th text-right">Taxable</th><th className="th text-right">Line total</th></tr></thead>
                <tbody>
                  {preview.lineItems.map((li) => (
                    <tr key={li.id}>
                      <td className="td">{li.productName}</td>
                      <td className="td font-mono text-[12px]">{li.batchNumber}</td>
                      <td className="td text-[13px]">{new Date(li.expiryDate).toLocaleDateString('en-IN')}</td>
                      <td className="td text-right">{li.quantity}</td>
                      <td className="td text-right text-[13px]">{li.discountPercent ? `${li.discountPercent}%` : '—'}</td>
                      <td className="td text-right text-[13px]">{li.gstRatePercent}%</td>
                      <td className="td text-right">{formatINR(li.taxableValue)}</td>
                      <td className="td text-right">{formatINR(li.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {previewError && <div className="badge badge-error px-3 py-2 rounded-md">{previewError}</div>}
        </div>

        <div className="card p-5 sticky top-6">
          <div className="eyebrow mb-3">Invoice summary</div>
          {!preview && <div className="text-[13px] text-[var(--color-mute)]">Add a customer and lines to see totals.</div>}
          {preview && (
            <div className="space-y-2 text-[14px]">
              <Row label="Taxable value" value={formatINR(preview.taxableTotal)} />
              {preview.isInterState ? (
                <Row label="IGST" value={formatINR(preview.igstTotal)} />
              ) : (
                <>
                  <Row label="CGST" value={formatINR(preview.cgstTotal)} />
                  <Row label="SGST" value={formatINR(preview.sgstTotal)} />
                </>
              )}
              <Row label="Round off" value={formatINR(preview.roundOff)} />
              <div className="border-t pt-2 mt-2" style={{ borderColor: 'var(--color-hairline)' }}>
                <div className="flex justify-between items-baseline">
                  <span className="font-semibold">Grand total</span>
                  <span className="text-[20px] font-semibold">{formatINR(preview.grandTotal)}</span>
                </div>
                <div className="text-[11px] text-[var(--color-mute)] mt-1">{amountInWords(preview.grandTotal)}</div>
                <div className="eyebrow mt-2">{preview.isInterState ? 'Inter-state · IGST' : 'Intra-state · CGST + SGST'}</div>
              </div>

              <div className="border-t pt-3 mt-1 space-y-2" style={{ borderColor: 'var(--color-hairline)' }}>
                <label className="block">
                  <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Payment mode</span>
                  <select className="input h-9" value={paymentMode} onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}>
                    {PAYMENT_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </label>
                {paymentMode === 'MIXED' && (
                  <label className="block">
                    <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Amount received ₹</span>
                    <input className="input h-9 text-right" type="number" min={0} max={preview.grandTotal} step="0.01"
                      value={amountReceived} onChange={(e) => setAmountReceived(Number(e.target.value))} />
                  </label>
                )}
                <Row label="Received now" value={formatINR(preview.amountReceived)} />
                <div className="flex justify-between">
                  <span className="text-[var(--color-body)]">Balance (on credit)</span>
                  <span className={round2(preview.grandTotal - preview.amountReceived) > 0 ? 'text-[var(--color-error)] font-medium' : ''}>
                    {formatINR(round2(preview.grandTotal - preview.amountReceived))}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <H1CaptureModal
        open={!!h1ModalProduct}
        product={h1ModalProduct}
        initial={h1ModalProduct ? h1Captures[h1ModalProduct.id] : undefined}
        onClose={() => setH1ModalProduct(null)}
        onSave={(capture) => { setH1Captures((m) => ({ ...m, [capture.productId]: capture })); setH1ModalProduct(null) }}
      />
    </Page>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-[var(--color-body)]">{label}</span>
      <span>{value}</span>
    </div>
  )
}
