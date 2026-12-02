import { describe, expect, it } from 'vitest'
import { closesSheet, isTextField, openSheet } from './sheetState'

describe('openSheet', () => {
  it('opens a card from the list or the reading, with its opener', () => {
    expect(openSheet(null, 'zephine', 'row')).toEqual({ key: 'zephine', opener: 'row' })
  })

  it('replaces the card from a link of the card, keeping the first opener (no history)', () => {
    const first = openSheet(null, 'zephine', 'reading link')
    expect(openSheet(first, 'le chat pito', 'link of the card')).toEqual({ key: 'le chat pito', opener: 'reading link' })
  })
})

describe('closesSheet', () => {
  it('closes on Escape wherever the focus is', () => {
    expect(closesSheet(true, 'Escape', false)).toBe(true)
  })

  it('leaves Escape to a text field, other keys alone, and does nothing when no card is open', () => {
    expect(closesSheet(true, 'Escape', true)).toBe(false)
    expect(closesSheet(true, 'Enter', false)).toBe(false)
    expect(closesSheet(false, 'Escape', false)).toBe(false)
  })
})

describe('isTextField', () => {
  it('knows inputs, text areas, selects and editable content', () => {
    expect(isTextField({ tagName: 'INPUT' })).toBe(true)
    expect(isTextField({ tagName: 'textarea' })).toBe(true)
    expect(isTextField({ tagName: 'DIV', isContentEditable: true })).toBe(true)
    expect(isTextField({ tagName: 'BUTTON' })).toBe(false)
    expect(isTextField(null)).toBe(false)
  })
})
