import type { RefObject } from 'react'
import { locateScene, sceneAt, type SceneKey } from '../../../app/scenes'
import type { Part } from '../../../domain/preparation'
import { offsetInColumn } from './columnOffset'
import { anchorBlocks, PREAMBLE_SELECTOR, READING_REGIONS_SELECTOR, regionScene, sceneSelector } from '../../organisms/ReadingColumn'

// The reading anchor of `useReadingScene`: measures on the DOM, without React state.

/**
 * Where the reading is (AD-10): the first block visible at the top of the
 * column, by its region (a scene, or the preamble), its index in the region,
 * and how far its top is above the top of the column.
 */
export interface Anchor {
  /** Scene of the block, or null for the preamble. */
  scene: SceneKey | null
  index: number
  offset: number
}

/** Smallest gap, in pixels, worth writing back to the scroll position: below it the reading stays put. */
const ANCHOR_SLACK = 1

/** The first block that reaches below the top of the column, or null when none does. */
export function findAnchor(column: HTMLElement, columnTop: number, parts: readonly Part[]): Anchor | null {
  for (const region of column.querySelectorAll(READING_REGIONS_SELECTOR)) {
    if (region.getBoundingClientRect().bottom <= columnTop) continue
    const blocks = anchorBlocks(region)
    const index = blocks.findIndex((block) => block.getBoundingClientRect().bottom > columnTop)
    if (index < 0) continue
    const number = regionScene(region)
    const scene = number === null ? null : sceneAt(parts, number)?.key
    if (scene === undefined) continue
    return { scene, index, offset: columnTop - blocks[index].getBoundingClientRect().top }
  }
  return null
}

/** The block of an anchor in the new content: same region, same index (or its last block). */
function anchorBlock(column: HTMLElement, parts: readonly Part[], anchor: Anchor): Element | null {
  const located = anchor.scene && locateScene(parts, anchor.scene)
  const region = anchor.scene
    ? located && column.querySelector(sceneSelector(located.number))
    : column.querySelector(PREAMBLE_SELECTOR)
  if (!region) return null
  const blocks = anchorBlocks(region)
  return blocks[Math.min(anchor.index, blocks.length - 1)] ?? null
}

/**
 * Puts the reading back on `anchor` (AD-15: after a refresh or a change of width of the column).
 * The only write of the anchor; none under `ANCHOR_SLACK`, nor when the block is gone.
 */
export function restoreAnchor(column: HTMLElement, parts: readonly Part[], anchor: Anchor) {
  const block = anchorBlock(column, parts, anchor)
  if (!block) return
  const gap = offsetInColumn(column, block) + anchor.offset
  if (Math.abs(gap) > ANCHOR_SLACK) column.scrollTop += gap
}

/**
 * Measures the anchor on the content still in the DOM when `parts` replace
 * another content of the same session; leaves it untouched otherwise.
 */
export function measureBeforeRender(
  column: HTMLElement | null,
  shownParts: RefObject<readonly Part[] | undefined>,
  shownSession: RefObject<string | null>,
  pendingAnchor: RefObject<Anchor | null>,
  parts: readonly Part[] | undefined,
  session: string | null,
) {
  const previous = shownParts.current
  if (!parts || !previous || parts === previous || session !== shownSession.current) return
  pendingAnchor.current = column ? findAnchor(column, column.getBoundingClientRect().top, previous) : null
}
