import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { readingSceneAt } from '../../../app/scenes'
import type { Part } from '../../../domain/preparation'
import { ALL_SCENES_SELECTOR } from '../../organisms/ReadingColumn'
import { findAnchor, measureBeforeRender, restoreAnchor, type Anchor } from './readingAnchor'

/** Rounding slack: a scene brought to the top by the outline counts as read. */
const TOP_TOLERANCE = 1

/** Tops of the scene sections, by rank, relative to the top of the column. */
function sceneTops(column: HTMLElement, columnTop: number): number[] {
  return [...column.querySelectorAll<HTMLElement>(ALL_SCENES_SELECTOR)].map(
    (scene) => scene.getBoundingClientRect().top - columnTop,
  )
}

/**
 * Scene being read, measured at most once per frame while Allan scrolls, and
 * the reading anchor: when a refresh changes the content of the session shown,
 * the first visible block is measured on the previous content, during the
 * render that replaces it, then put back where it was before paint. Another
 * session (`session` changes) starts at its top instead. The same content
 * (`parts` unchanged) never scrolls. When the width of the column changes
 * (AD-16 threshold crossed, window resized, tablet turned), the anchor of the
 * last measure is put back before paint. Nothing scrolls on its own otherwise (AD-15).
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
  /** Anchor of the last measure, and the width of the column it was measured at. */
  const lastAnchor = useRef<Anchor | null>(null)
  const anchorWidth = useRef<number | null>(null)

  // During render, the DOM still holds the previous content: the only moment to measure where
  // the reading is just before it changes (no `getSnapshotBeforeUpdate` with hooks). No side
  // effect but the measure: a second render (StrictMode) only measures again.
  // oxlint-disable-next-line react/refs -- measuring the DOM before it changes is the point (see above)
  measureBeforeRender(readingRef.current, shownParts, shownSession, pendingAnchor, parts, session)

  const measure = useCallback(() => {
    const column = readingRef.current
    const shown = shownParts.current
    if (!column || !shown) return
    const { top, width } = column.getBoundingClientRect()
    setReading(readingSceneAt(sceneTops(column, top), TOP_TOLERANCE))
    // A measure on a new width (a frame of `resize` before the observer) would keep where the
    // reading landed, not where it was: the anchor is only kept at the width it holds for.
    if (width === anchorWidth.current) lastAnchor.current = findAnchor(column, top, shown)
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
      lastAnchor.current = null
      anchorWidth.current = null
      setReading(null)
      return
    }
    if (otherSession) column.scrollTop = 0
    else if (previous && previous !== parts && kept) restoreAnchor(column, parts, kept)
    anchorWidth.current = column.getBoundingClientRect().width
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
    // After layout and before paint: the column has its new width, the reading is put back on its anchor.
    const onResize = () => {
      const { width } = column.getBoundingClientRect()
      if (width === anchorWidth.current) return
      anchorWidth.current = width
      const [anchor, shown] = [lastAnchor.current, shownParts.current]
      if (anchor && shown) restoreAnchor(column, shown, anchor)
      measure()
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onResize)
    observer?.observe(column)
    column.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      observer?.disconnect()
      column.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [readingRef, hasContent, measure])

  return reading
}
