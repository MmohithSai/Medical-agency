import { type ReactNode, useEffect } from 'react'

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
  width?: number
}

export function Modal({ open, onClose, title, subtitle, children, footer, width = 560 }: ModalProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-40 flex items-start justify-center p-6 overflow-y-auto"
      style={{ background: '#17171733' }}
      onMouseDown={onClose}
    >
      <div
        className="card mt-[6vh] w-full"
        style={{ maxWidth: width, boxShadow: 'var(--shadow-modal)' }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-5 pb-3 border-b" style={{ borderColor: 'var(--color-hairline)' }}>
          <h2 className="text-[18px] font-semibold leading-6">{title}</h2>
          {subtitle && <p className="text-[13px] text-[var(--color-mute)] mt-1">{subtitle}</p>}
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer && (
          <div
            className="px-5 py-3 border-t flex justify-end gap-2"
            style={{ borderColor: 'var(--color-hairline)', background: 'var(--color-canvas-soft)' }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}
