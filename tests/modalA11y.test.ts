import { describe, it, expect } from 'vitest'
import { dialogAriaProps, trapTabIndex, FOCUSABLE_SELECTOR } from '../src/components/ui/modalA11y'

// M5: accessible modal — labelled dialog role + a focus trap that wraps at both ends.
describe('dialogAriaProps', () => {
  it('marks the element as a labelled modal dialog', () => {
    expect(dialogAriaProps('title-1')).toEqual({
      role: 'dialog',
      'aria-modal': true,
      'aria-labelledby': 'title-1'
    })
  })
})

describe('trapTabIndex', () => {
  it('advances forward and wraps from last to first', () => {
    expect(trapTabIndex(3, 0, false)).toBe(1)
    expect(trapTabIndex(3, 2, false)).toBe(0) // wrap forward
  })

  it('moves backward and wraps from first to last on shift+tab', () => {
    expect(trapTabIndex(3, 2, true)).toBe(1)
    expect(trapTabIndex(3, 0, true)).toBe(2) // wrap backward
  })

  it('handles focus currently outside the trap (index -1)', () => {
    expect(trapTabIndex(3, -1, false)).toBe(0)
    expect(trapTabIndex(3, -1, true)).toBe(2)
  })

  it('returns -1 when nothing is focusable', () => {
    expect(trapTabIndex(0, -1, false)).toBe(-1)
  })
})

describe('FOCUSABLE_SELECTOR', () => {
  it('excludes disabled controls and tabindex=-1', () => {
    expect(FOCUSABLE_SELECTOR).toContain('button:not([disabled])')
    expect(FOCUSABLE_SELECTOR).toContain('[tabindex]:not([tabindex="-1"])')
  })
})
