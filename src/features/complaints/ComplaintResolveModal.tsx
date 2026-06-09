import { useEffect, useState } from 'react'
import type { ComplaintDTO, ComplaintResolveInput } from '@shared/dto'
import { COMPLAINT_STATUS, type ComplaintStatus } from '@shared/enums'
import { Modal } from '../../components/ui/Modal'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'

const STATUS_LABEL: Record<ComplaintStatus, string> = {
  OPEN: 'Open', IN_PROGRESS: 'In progress', RESOLVED: 'Resolved'
}

interface Props {
  open: boolean
  complaint: ComplaintDTO | null
  onClose: () => void
  onDone: () => void
}

export function ComplaintResolveModal({ open, complaint, onClose, onDone }: Props) {
  const toast = useToast()
  const [status, setStatus] = useState<ComplaintStatus>('IN_PROGRESS')
  const [resolution, setResolution] = useState('')
  const [handledBy, setHandledBy] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open || !complaint) return
    setStatus(complaint.status === 'OPEN' ? 'IN_PROGRESS' : complaint.status)
    setResolution(complaint.resolution)
    setHandledBy(complaint.handledBy)
  }, [open, complaint])

  async function submit() {
    if (!complaint) return
    if (status === 'RESOLVED' && !resolution.trim()) { toast.error('Record how it was resolved'); return }
    setBusy(true)
    try {
      const input: ComplaintResolveInput = { status, resolution, handledBy }
      await call('complaint:setStatus', { id: complaint.id, ...input })
      toast.success('Complaint updated')
      onDone()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed to update') }
    finally { setBusy(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title="Update complaint" subtitle={complaint?.description} width={520}
      footer={<>
        <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn btn-primary" onClick={submit} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </>}>
      <div className="grid grid-cols-2 gap-4">
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Status</span>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value as ComplaintStatus)}>
            {COMPLAINT_STATUS.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Handled by</span>
          <input className="input" value={handledBy} onChange={(e) => setHandledBy(e.target.value)} placeholder="Staff name" />
        </label>
        <label className="block col-span-2">
          <span className="block text-[12px] font-medium text-[var(--color-body)] mb-1">Resolution{status === 'RESOLVED' ? '' : ' (optional)'}</span>
          <textarea className="input min-h-[72px]" value={resolution} onChange={(e) => setResolution(e.target.value)} placeholder="How it was / will be resolved…" />
        </label>
      </div>
    </Modal>
  )
}
