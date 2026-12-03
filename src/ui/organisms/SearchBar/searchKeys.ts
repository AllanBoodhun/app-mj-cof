/** What a key typed in the search field does to the list of results. */
export type SearchKeyAction =
  | { type: 'move'; index: number }
  | { type: 'choose'; index: number }
  | { type: 'close' }
  /** Tab: the bar is modal, the focus stays in the field. */
  | { type: 'stay' }
  | { type: 'none' }

/**
 * Keyboard of the search field: arrows, Home and End move in the results, Enter
 * chooses the active one, Escape closes, Tab stays in the field. Without results,
 * the other keys stay with the field.
 */
export function searchKeyAction(key: string, active: number, count: number): SearchKeyAction {
  if (key === 'Escape') return { type: 'close' }
  if (key === 'Tab') return { type: 'stay' }
  if (count === 0) return { type: 'none' }
  switch (key) {
    case 'ArrowDown':
      return { type: 'move', index: Math.min(active + 1, count - 1) }
    case 'ArrowUp':
      return { type: 'move', index: Math.max(active - 1, 0) }
    case 'Home':
      return { type: 'move', index: 0 }
    case 'End':
      return { type: 'move', index: count - 1 }
    case 'Enter':
      return active >= 0 && active < count ? { type: 'choose', index: active } : { type: 'none' }
    default:
      return { type: 'none' }
  }
}
