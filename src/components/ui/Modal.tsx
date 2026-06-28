import { type ReactNode, useEffect, useId, useRef } from 'react'
import { dialogAriaProps, FOCUSABLE_SELECTOR, trapTabIndex } from './modalA11y'

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
  width?: number
  /**
   * M5: whether clicking the overlay dismisses the modal. Default true for simple modals;
   * pass false for input-heavy or destructive dialogs so an accidental click can't discard work.
   */
  dismissable?: boolean
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  width = 560,
  dismissable = true
}: ModalProps) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const restoreFocusRef = useRef<HTMLElement | null>(null)

  // Escape closes; Tab is trapped inside the dialog.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
        return
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const nodes = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
        if (nodes.length === 0) {
          e.preventDefault()
          return
        }
        const currentIndex = nodes.indexOf(document.activeElement as HTMLElement)
        const nextIndex = trapTabIndex(nodes.length, currentIndex, e.shiftKey)
        e.preventDefault()
        nodes[nextIndex]?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  // Move focus into the dialog on open; restore it to the trigger on close.
  useEffect(() => {
    if (!open) return
    restoreFocusRef.current = document.activeElement as HTMLElement | null
    const node = dialogRef.current
    if (node) {
      const first = node.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)
      ;(first ?? node).focus()
    }
    return () => restoreFocusRef.current?.focus?.()
  }, [open])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-40 flex items-start justify-center p-6 overflow-y-auto"
      style={{ background: '#17171733' }}
      onMouseDown={dismissable ? onClose : undefined}
    >
      <div
        ref={dialogRef}
        {...dialogAriaProps(titleId)}
        tabIndex={-1}
        className="card mt-[6vh] w-full"
        style={{ maxWidth: width, boxShadow: 'var(--shadow-modal)' }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-5 pb-3 border-b" style={{ borderColor: 'var(--color-hairline)' }}>
          <h2 id={titleId} className="text-[18px] font-semibold leading-6">
            {title}
          </h2>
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
