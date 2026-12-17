import { useCallback, useLayoutEffect, useRef } from 'react'
import type { useDrawer } from './useDrawer'
import type { EntitySheet } from './useEntitySheet'

/**
 * Opens a card of the panel (a link of the text, a search result, « Détails »). Under the one-column
 * width the card is only seen in the drawer of the panel: opening it opens that drawer, and the card
 * leaves with the drawer, however it closes (AD-16). A card opened from the drawer's own list keeps its
 * opener; one opened from outside gives the focus back with the drawer, not with the card.
 */
export function useCardInDrawer(oneColumn: boolean, drawers: ReturnType<typeof useDrawer>, sheet: EntitySheet) {
  const { drawer, show } = drawers
  // Read when a card opens: the opener keeps its identity, so the links and the search are not rebuilt by a drawer.
  const outside = useRef(false)
  useLayoutEffect(() => {
    outside.current = oneColumn && drawer !== 'panel'
  }, [oneColumn, drawer])
  const { sheet: card, open, drop } = sheet

  // Before paint: no card hangs out of sight when the drawer closes, or when the threshold is crossed downwards.
  useLayoutEffect(() => {
    if (oneColumn && drawer !== 'panel' && card) drop()
  }, [oneColumn, drawer, card, drop])

  return useCallback(
    (key: string, opener: HTMLElement) => {
      show('panel', opener)
      open(key, outside.current ? null : opener)
    },
    [show, open],
  )
}
