import { useEffect, type RefObject } from 'react'
import { isTextField } from './sheetState'

/** True for a plain « n », without Ctrl, Alt, Cmd nor Shift. */
export const isNoteShortcut = (event: KeyboardEvent) =>
  event.key === 'n' && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey

/**
 * « n » from anywhere on the session screen, while `enabled` (the leading tab, with
 * a session): the focus goes to the field of the notes bar, without writing the
 * « n » nor moving the reading. In a text field, « n » stays a letter.
 */
export function useNoteShortcut(fieldRef: RefObject<HTMLInputElement | null>, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isNoteShortcut(event) || isTextField(event.target as HTMLElement | null)) return
      event.preventDefault()
      fieldRef.current?.focus({ preventScroll: true })
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [fieldRef, enabled])
}
