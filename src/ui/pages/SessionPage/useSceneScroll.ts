import { useCallback, useRef } from 'react'
import { sceneSelector } from '../../organisms/ReadingColumn'

/**
 * Scrolls the reading column, and only it, to a scene (EXPERIENCE.md: only Allan's
 * own scrolling, the outline and « ↩ Revenir » move the reading). `scrollIntoView`
 * is avoided because it may also scroll the page and the other columns.
 */
export function useSceneScroll() {
  const readingRef = useRef<HTMLElement>(null)
  const scrollToScene = useCallback((number: number) => {
    const column = readingRef.current
    const scene = column?.querySelector<HTMLElement>(sceneSelector(number))
    if (!column || !scene) return
    const top = scene.getBoundingClientRect().top - column.getBoundingClientRect().top + column.scrollTop
    column.scrollTo({ top })
  }, [])
  return { readingRef, scrollToScene }
}
