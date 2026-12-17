import { useCallback, useSyncExternalStore } from 'react'
import { COARSE_POINTER_QUERY } from './layout'

/** Whether `query` matches now, followed as it changes (window resized, tablet turned). */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false)
}

/** Whether the main pointer is a finger (AD-16): no notes bar, no « n », a magnifier to search. Follows the browser's signal. */
export const useCoarsePointer = () => useMediaQuery(COARSE_POINTER_QUERY)
