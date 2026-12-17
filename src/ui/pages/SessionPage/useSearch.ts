import { useCallback, useEffect, useRef, useState } from 'react'

/** True for Ctrl+K, or Cmd+K on a Mac. */
const isSearchShortcut = (event: KeyboardEvent) =>
  (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k'

/**
 * The Ctrl+K search over the session screen, while `enabled` (a preparation is shown).
 * Keeps the element focused before Ctrl+K: closing gives it the focus back, and a chosen
 * result opens in the panel with it as opener, as a link of the text does. Never touches
 * the reading: every focus moves with `preventScroll`.
 */
export function useSearch(openSheet: (key: string, opener: HTMLElement) => void, enabled: boolean) {
  const [isOpen, setOpen] = useState(false)
  const opened = useRef(false)
  const opener = useRef<HTMLElement | null>(null)

  const update = (next: boolean) => {
    opened.current = next
    setOpen(next)
  }

  // Ctrl+K from anywhere, text fields included; the browser does nothing else.
  useEffect(() => {
    if (!enabled) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isSearchShortcut(event)) return
      event.preventDefault()
      if (opened.current) return
      const focused = document.activeElement
      opener.current = focused instanceof HTMLElement ? focused : document.body
      update(true)
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [enabled])

  // No preparation any more: no search either.
  useEffect(() => {
    if (!enabled && opened.current) update(false)
  }, [enabled])

  /** Opens the search from a button (the magnifier): it gets the focus back when the search closes without a choice. */
  const show = useCallback(
    (from: HTMLElement) => {
      if (!enabled || opened.current) return
      opener.current = from
      update(true)
    },
    [enabled],
  )

  const close = useCallback(() => {
    if (!opened.current) return
    update(false)
    const back = opener.current
    opener.current = null
    if (back?.isConnected) back.focus({ preventScroll: true })
  }, [])

  const choose = useCallback(
    (key: string) => {
      const from = opener.current ?? document.body
      opener.current = null
      update(false)
      openSheet(key, from)
    },
    [openSheet],
  )

  return { isOpen: isOpen && enabled, show, close, choose }
}
