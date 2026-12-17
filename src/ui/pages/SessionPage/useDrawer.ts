import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { DrawerSide } from '../../templates/ThreeColumns'
import { isTextField } from './sheetState'
import { isNoteShortcut } from './useNoteShortcut'

/**
 * The drawer open on the session screen (AD-16): the one value of the page, `null` for none and always
 * `null` over the one-column width. One drawer at a time. Escape closes it last: after the list of
 * sessions and the search (which keep their Escape) and after the card open in the panel. « n » closes
 * it too, and the note shortcut takes the focus to the notes field.
 */
export function useDrawer(oneColumn: boolean, sheetOpen: boolean, noteShortcut = true) {
  const [drawer, setDrawer] = useState<DrawerSide | null>(null)
  // Threshold crossed upwards: the drawer is gone, and none opens on its own when crossing back.
  if (!oneColumn && drawer !== null) setDrawer(null)
  const open = oneColumn ? drawer : null

  // What opened the drawer, other than its button (a link, a search result, « Détails »): it gets the focus back.
  const origin = useRef<HTMLElement | null>(null)
  const shown = useRef(open)
  const toggle = useCallback((side: DrawerSide) => {
    origin.current = null
    setDrawer((current) => (current === side ? null : side))
  }, [])
  const close = useCallback(() => setDrawer(null), [])
  /** Opens `side` for a card; `from` is where the focus goes when the drawer closes. A no-op over the one-column width. */
  const show = useCallback(
    (side: DrawerSide, from: HTMLElement | null) => {
      if (!oneColumn) return
      if (shown.current !== side) origin.current = from && from !== document.body ? from : null
      setDrawer(side)
    },
    [oneColumn],
  )
  /** `act`, after closing the drawer: choosing a scene, another session or the home closes the outline. */
  const closing =
    <Args extends unknown[]>(act: (...args: Args) => void) =>
    (...args: Args) => {
      close()
      act(...args)
    }

  // The drawer closed: its button took the focus (`useDrawerFocus`); what opened the drawer takes it from there,
  // unless the focus went elsewhere on purpose (« n » to the notes field).
  useLayoutEffect(() => {
    shown.current = open
    if (open === 'panel') return
    const back = origin.current
    origin.current = null
    // Threshold crossed upwards: no drawer closed, the card stays where it is and so does the focus.
    if (oneColumn && open === null && back?.isConnected && !isTextField(document.activeElement as HTMLElement | null)) back.focus({ preventScroll: true })
  }, [open, oneColumn])

  // Read when Escape is pressed: the card's own listener may come before or after this one.
  const sheet = useRef(sheetOpen)
  useEffect(() => {
    sheet.current = sheetOpen
  }, [sheetOpen])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (noteShortcut && isNoteShortcut(event) && !isTextField(event.target as HTMLElement | null)) return close()
      if (event.key !== 'Escape' || event.defaultPrevented || sheet.current) return
      event.preventDefault()
      close()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, close, noteShortcut])

  return { drawer: open, toggle, close, closing, show }
}
