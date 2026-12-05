import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { closesSheet, isTextField, openSheet, type OpenSheet } from './sheetState'

/**
 * Key of « État du grimoire », opened in the panel like a card. No card has it (a NUL never
 * comes from a file name or a link); a refresh or a change of cards never closes this view.
 */
export const STATUS_SHEET_KEY = '\u0000vault-status'

/**
 * The card open in the session panel: an entity card of `cards`, a session card of `sessionCards`,
 * a rule card of `ruleCards` (their keys never meet: a session or rule key starts with a NUL) or
 * « État du grimoire ». Never touches the reading: the focus moves with `preventScroll`, and the
 * list keeps its own position.
 */
export function useEntitySheet(
  cards: ReadonlyMap<string, unknown> | undefined,
  sessionCards?: ReadonlyMap<string, unknown>,
  ruleCards?: ReadonlyMap<string, unknown>,
) {
  const [sheet, setSheet] = useState<OpenSheet<HTMLElement> | null>(null)
  const current = useRef(sheet)
  /** The list scroller, hidden while a card is open. */
  const listRef = useRef<HTMLDivElement>(null)
  /** « ← » of the card, focused when a card opens. */
  const backRef = useRef<HTMLButtonElement>(null)
  const listScroll = useRef(0)
  const returnFocus = useRef<HTMLElement | null>(null)
  /** Set by a closing that brings the list back at the position it had when the card opened. */
  const restoreList = useRef(false)

  const update = (next: OpenSheet<HTMLElement> | null) => {
    current.current = next
    setSheet(next)
  }

  const open = useCallback((key: string, opener: HTMLElement) => {
    if (!current.current) listScroll.current = listRef.current?.scrollTop ?? 0
    // « État du grimoire » gives the focus back to its own « Détails », even over an open card.
    // A card opened over « État du grimoire » gives the focus back to its own opener, not to « Détails ».
    const from = current.current?.key === STATUS_SHEET_KEY ? null : current.current
    update(key === STATUS_SHEET_KEY ? { key, opener } : openSheet(from, key, opener))
  }, [])

  const close = useCallback(() => {
    if (!current.current) return
    returnFocus.current = current.current.opener
    restoreList.current = true
    update(null)
  }, [])

  /**
   * Closes a card that a refresh dropped. By then the page has already removed the card, so a
   * focus that was in it is lost (on `body`): it goes back to the opener. Elsewhere, it stays
   * where Allan put it.
   */
  const dismiss = useCallback(() => {
    const open = current.current
    if (!open) return
    const focused = document.activeElement
    const lost = !focused || focused === document.body
    returnFocus.current = lost ? open.opener : null
    restoreList.current = true
    update(null)
  }, [])

  /**
   * Closes the card for another session: the list starts at its top, the focus stays where it is.
   * « État du grimoire » stays open: it is about the vault, not the session.
   */
  const reset = useCallback(() => {
    listScroll.current = 0
    if (listRef.current) listRef.current.scrollTop = 0
    if (current.current?.key === STATUS_SHEET_KEY) return
    returnFocus.current = null
    restoreList.current = false
    update(null)
  }, [])

  // Before paint: the list comes back at its own position, the focus where the card was opened.
  useLayoutEffect(() => {
    if (sheet) {
      backRef.current?.focus({ preventScroll: true })
      return
    }
    if (restoreList.current && listRef.current) listRef.current.scrollTop = listScroll.current
    restoreList.current = false
    const opener = returnFocus.current
    returnFocus.current = null
    if (opener?.isConnected) opener.focus({ preventScroll: true })
  }, [sheet])

  // A refresh or another session may drop the open card: close it, so that the next one starts afresh.
  // A session card stays while its session does, a rule card while its rule does. « État du grimoire » only closes with the panel itself,
  // when no preparation is shown.
  useEffect(() => {
    if (!sheet) return
    const kept =
      sheet.key === STATUS_SHEET_KEY ? Boolean(cards) : Boolean(cards?.has(sheet.key) || sessionCards?.has(sheet.key) || ruleCards?.has(sheet.key))
    if (!kept) dismiss()
  }, [sheet, cards, sessionCards, ruleCards, dismiss])

  useEffect(() => {
    if (!sheet) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (!closesSheet(true, event.key, isTextField(event.target as HTMLElement | null))) return
      event.preventDefault()
      close()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [sheet, close])

  return { sheet, open, close, reset, listRef, backRef }
}

export type EntitySheet = ReturnType<typeof useEntitySheet>
