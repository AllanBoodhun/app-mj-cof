/** The card open in the session panel, and the element to give the focus back to when it closes. */
export interface OpenSheet<Opener> {
  key: string
  opener: Opener
}

/**
 * Opens a card. From an open card (a link of the card), the new card takes its
 * place and keeps the first opener: there is no history, « ← » always goes back
 * to the list and the focus to where the first card was opened.
 */
export function openSheet<Opener>(current: OpenSheet<Opener> | null, key: string, opener: Opener): OpenSheet<Opener> {
  return { key, opener: current ? current.opener : opener }
}

/** True for a text field, where Escape belongs to the field. */
export function isTextField(target: { tagName?: string; isContentEditable?: boolean } | null): boolean {
  if (!target) return false
  return target.isContentEditable === true || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName?.toUpperCase() ?? '')
}

/** True when the key closes the open card: Escape, wherever the focus is, except in a text field. */
export function closesSheet(open: boolean, key: string, inTextField: boolean): boolean {
  return open && key === 'Escape' && !inTextField
}
