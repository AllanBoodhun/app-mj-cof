import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { readingSceneAt } from '../../../app/scenes'
import type { Part } from '../../../domain/preparation'
import { ALL_SCENES_SELECTOR } from '../../organisms/ReadingColumn'
import { offsetInColumn } from './columnOffset'
import { anchorBlock, measureBeforeRender, type Anchor } from './readingAnchor'

/** Rounding slack: a scene brought to the top by the outline counts as read. */
const TOP_TOLERANCE = 1

/** Tops of the scene sections, by rank, relative to the top of the column. */
function sceneTops(column: HTMLElement, columnTop: number): number[] {
  return [...column.querySelectorAll<HTMLElement>(ALL_SCENES_SELECTOR)].map(
    (scene) => scene.getBoundingClientRect().top - columnTop,
  )
}

/** Smallest gap, in pixels, worth writing back to the scroll position: below it the reading stays put. */
const ANCHOR_SLACK = 1

/**
 * Scene being read, measured at most once per frame while Allan scrolls, and
 * the reading anchor: when a refresh changes the content of the session shown,
 * the first visible block is measured on the previous content, during the
 * render that replaces it, then put back where it was before paint. Another
 * session (`session` changes) starts at its top instead. The same content
 * (`parts` unchanged) never scrolls; nothing scrolls on its own otherwise.
 */
export function useReadingScene(
  readingRef: RefObject<HTMLElement | null>,
  parts: readonly Part[] | undefined,
  session: string | null,
) {
  const [reading, setReading] = useState<number | null>(null)
  const shownParts = useRef<readonly Part[] | undefined>(undefined)
  const shownSession = useRef(session)
  /** Anchor measured on the content still in the DOM, for the new content about to replace it. */
  const pendingAnchor = useRef<Anchor | null>(null)

  // During render, the DOM still holds the previous content: the only moment to measure where
  // the reading is just before it changes (no `getSnapshotBeforeUpdate` with hooks). No side
  // effect but the measure: a second render (StrictMode) only measures again.
  // oxlint-disable-next-line react/refs -- measuring the DOM before it changes is the point (see above)
  measureBeforeRender(readingRef.current, shownParts, shownSession, pendingAnchor, parts, session)

  const measure = useCallback(() => {
    const column = readingRef.current
    if (!column || !shownParts.current) return
    setReading(readingSceneAt(sceneTops(column, column.getBoundingClientRect().top), TOP_TOLERANCE))
  }, [readingRef])

  // Before paint: a new content of the same session is put back on its anchor, then measured.
  useLayoutEffect(() => {
    const previous = shownParts.current
    shownParts.current = parts
    const otherSession = shownSession.current !== session
    shownSession.current = session
    const kept = pendingAnchor.current
    pendingAnchor.current = null
    const column = readingRef.current
    if (!column || !parts) {
      setReading(null)
      return
    }
    if (otherSession) column.scrollTop = 0
    else if (previous && previous !== parts && kept) {
      const block = anchorBlock(column, parts, kept)
      if (block) {
        const gap = offsetInColumn(column, block) + kept.offset
        if (Math.abs(gap) > ANCHOR_SLACK) column.scrollTop += gap
      }
    }
    measure()
  }, [parts, session, readingRef, measure])

  const hasContent = parts !== undefined
  useEffect(() => {
    const column = readingRef.current
    if (!column || !hasContent) return
    let frame = 0
    const onScroll = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        measure()
      })
    }
    column.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      column.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [readingRef, hasContent, measure])

  return reading
}
