// M5: pure helpers for accessible modal behavior, kept separate from the React component so the
// ARIA wiring and focus-trap math are unit-testable without a DOM test harness.

/** ARIA props that make a div a labelled modal dialog for screen readers. */
export function dialogAriaProps(titleId: string): {
  role: 'dialog'
  'aria-modal': true
  'aria-labelledby': string
} {
  return { role: 'dialog', 'aria-modal': true, 'aria-labelledby': titleId }
}

/** Selector for the elements a focus trap should cycle through. */
export const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Index to move focus to when Tab / Shift+Tab is pressed, wrapping at the ends so focus never
 * leaves the dialog. Returns -1 when there is nothing focusable.
 */
export function trapTabIndex(count: number, currentIndex: number, shiftKey: boolean): number {
  if (count <= 0) return -1
  if (shiftKey) return currentIndex <= 0 ? count - 1 : currentIndex - 1
  return currentIndex >= count - 1 ? 0 : currentIndex + 1
}
