/** What a key does in the open list of the session picker (lot 6). */
export type PickerKeyAction =
  | { type: 'move'; index: number }
  | { type: 'choose'; index: number }
  | { type: 'close' }
  | { type: 'none' }

/** Keyboard of the open list: arrows, Home and End move, Enter and Space choose, Escape and Tab close. */
export function pickerKeyAction(key: string, active: number, count: number): PickerKeyAction {
  if (count === 0) return key === 'Escape' || key === 'Tab' ? { type: 'close' } : { type: 'none' }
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
    case ' ':
      return { type: 'choose', index: active }
    case 'Escape':
    case 'Tab':
      return { type: 'close' }
    default:
      return { type: 'none' }
  }
}
