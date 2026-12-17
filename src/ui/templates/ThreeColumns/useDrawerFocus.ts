import { useLayoutEffect, useRef } from 'react'

/** A drawer of the one-column screen (AD-16): the outline on the left, the panel on the right. */
export type DrawerSide = 'outline' | 'panel'

/**
 * Focus of the drawers: into a drawer when it opens, back on its button when it closes (EXPERIENCE.md,
 * Tiroirs), unless the focus already went elsewhere (« n » to the notes field). Before paint and with `preventScroll`: it never moves the reading (AD-15). A button the bar
 * no longer shows (threshold crossed upwards) is left alone.
 */
export function useDrawerFocus(open: DrawerSide | null) {
  const drawers = { outline: useRef<HTMLDivElement>(null), panel: useRef<HTMLDivElement>(null) }
  const buttons = { outline: useRef<HTMLButtonElement>(null), panel: useRef<HTMLButtonElement>(null) }
  const previous = useRef(open)

  useLayoutEffect(() => {
    const before = previous.current
    previous.current = open
    if (before === open) return
    if (open) drawers[open].current?.focus({ preventScroll: true })
    else if (before) {
      const focused = document.activeElement
      const left = !focused || focused === document.body || drawers[before].current?.contains(focused)
      if (left) buttons[before].current?.focus({ preventScroll: true })
    }
    // The refs are stable: only a change of the open drawer moves the focus.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // The focus lost inside an open drawer (the card that had it closed): back on the drawer, as when it opened.
  useLayoutEffect(() => {
    if (!open) return
    const focused = document.activeElement
    if (!focused || focused === document.body) drawers[open].current?.focus({ preventScroll: true })
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  })

  return { drawers, buttons }
}
