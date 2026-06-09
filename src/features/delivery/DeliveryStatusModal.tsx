import { useEffect, useState } from 'react'
import type { HomeDeliveryDTO, DeliveryStatusInput } from '@shared/dto'
import { Modal } from '../../components/ui/Modal'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'

interface Props {
  open: boolean
  delivery: HomeDeliveryDTO | null
  /** The status this modal is confirming: DELIVERED captures proof, FAILED captures a reason. */
  target: 'DELIVERED' | 'FAILED'
  onClose: () => void
  onDone: () => void
}

export function DeliveryStatusModal({ open, delivery, target, onClose, onDone }: Props) {
  const toast = useToast()
  const [failedReason, setFailedReason] = useState('')
  const [proofPath, setProofPath] = useState('')
  const [attaching, setAttaching] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => { if (open) { setFailedReason(''); setProofPath('') } }, [open])

  async function attach() {
    setAttaching(true)
    try {
      const res = await call('attachment:pick', { category: 'delivery' })
      if (res) { setProofPath(res.relativePath); toast.success('Proof attached') }
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Attach failed') }
    finally { setAttaching(false) }
  }

  async function submit() {
    if (!delivery) return
    if (target === 'FAILED' && !failedReason.trim()) { toast.error('Record the reason it failed'); return }
    setBusy(true)
    try {
      const input: DeliveryStatusInput = { status: target, failedReason, proofPath }
      await call('delivery:setStatus', { id: delivery.id, ...input })
      toast.success(target === 'DELIVERED' ? 'Marked delivered' : 'Marked failed')
      onDone()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to update') }
    finally { setBusy(false) }
  }

  return (
    <Modal open={open} onClose={onClose}
      title={target === 'DELIVERED' ? 'Mark delivered' : 'Mark delivery failed'}
      subtitle={delivery ? `${delivery.customerName} · ${delivery.address}` : ''}
      width={500}
      footer={<>
        <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button className={`btn ${target === 'FAILED' ? 'btn-danger' : 'btn-primary'}`} onClick={submit} disabled={busy}>
          {busy ? 'Saving…' : target === 'DELIVERED' ? 'Confirm delivered' : 'Confirm failed'}
        </button>
      </>}>
      {target === 'FAILED' ? (
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Reason</span>
          <input className="input" value={failedReason} onChange={(e) => setFailedReason(e.target.value)} placeholder="e.g. recipient unavailable / wrong address" />
        </label>
      ) : (
        <div className="flex items-center gap-3">
          <button className="btn btn-secondary h-9" onClick={attach} disabled={attaching}>{attaching ? 'Attaching…' : proofPath ? 'Replace proof' : 'Attach delivery proof'}</button>
          {proofPath && <span className="text-[12px] text-[var(--color-mute)]">Proof attached ✓</span>}
        </div>
      )}
    </Modal>
  )
}
