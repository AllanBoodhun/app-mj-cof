import { ONE_COLUMN_QUERY } from '../../layout'
import { useCoarsePointer, useMediaQuery } from '../../useMediaQuery'
import { useDrawer } from './useDrawer'

/**
 * How the session screen lays out (AD-16). Under 1 000 px, the reading alone; the outline and the panel in drawers,
 * unless there is no preparation. A finger as main pointer (`touch`): no notes bar nor « n », a magnifier instead.
 */
export function useLayoutMode(hasPreparation: boolean, sheetOpen: boolean) {
  const oneColumn = useMediaQuery(ONE_COLUMN_QUERY) && hasPreparation
  const touch = useCoarsePointer()
  const drawers = useDrawer(oneColumn, sheetOpen, !touch)
  return { oneColumn, touch, drawers }
}
