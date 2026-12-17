import { useCallback, useEffect, useRef, useState } from 'react'
import type { DrawerSide } from '../../templates/ThreeColumns'
import { isTextField } from './sheetState'
import { isNoteShortcut } from './useNoteShortcut'

/**
 * The drawer open on the session screen (AD-16): the one value of the page, `null` for none and always
 * `null` over the one-column width. One drawer at a time. Escape closes it last: after the list of
 * sessions and the search (which keep their Escape) and after the card open in the panel. « n » closes
 * it too, and the note shortcut takes the focus to the notes field.
 */
export function useDrawer(oneColumn: boolean, sheetOpen: boolean) {
  const [drawer, setDrawer] = useState<DrawerSide | null>(null)
  // Threshold crossed upwards: the drawer is gone, and none opens on its own when crossing back.
  if (!oneColumn && drawer !== null) setDrawer(null)
  const open = oneColumn ? drawer : null

  const toggle = useCallback((side: DrawerSide) => setDrawer((current) => (current === side ? null : side)), [])
  const close = useCallback(() => setDrawer(null), [])
  /** `act`, after closing the drawer: choosing a scene, another session or the home closes the outline. */
  const closing =
    <Args extends unknown[]>(act: (...args: Args) => void) =>
    (...args: Args) => {
      close()
      act(...args)
    }

  // Read when Escape is pressed: the card's own listener may come before or after this one.
  const sheet = useRef(sheetOpen)
  useEffect(() => {
    sheet.current = sheetOpen
  }, [sheetOpen])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (isNoteShortcut(event) && !isTextField(event.target as HTMLElement | null)) return close()
      if (event.key !== 'Escape' || event.defaultPrevented || sheet.current) return
      event.preventDefault()
      close()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, close])

  return { drawer: open, toggle, close, closing }
}
