const ATTRIBUTE = 'data-scene'
const PREAMBLE_ATTRIBUTE = 'data-preamble'
/** Set by the block list on its root (`BlockList`). */
const BLOCK_LIST_SELECTOR = '[data-block-list]'

/** Attribute that marks the section of a scene, by its 1-based rank in the session. */
export function sceneAnchor(number: number): Record<string, string> {
  return { [ATTRIBUTE]: String(number) }
}

/** Selector of the section of a scene, for the page that scrolls the reading column. */
export function sceneSelector(number: number): string {
  return `[${ATTRIBUTE}="${number}"]`
}

/** Selector of every scene section, in reading order (i.e. by rank). */
export const ALL_SCENES_SELECTOR = `[${ATTRIBUTE}]`

/** Attribute that marks the preamble of the preparation. */
export const PREAMBLE_ANCHOR: Record<string, string> = { [PREAMBLE_ATTRIBUTE]: '' }
export const PREAMBLE_SELECTOR = `[${PREAMBLE_ATTRIBUTE}]`
/** The preamble and every scene section, in reading order. */
export const READING_REGIONS_SELECTOR = `${PREAMBLE_SELECTOR}, ${ALL_SCENES_SELECTOR}`

/** Rank of the scene of a region, or null for the preamble. */
export function regionScene(region: Element): number | null {
  const value = region.getAttribute(ATTRIBUTE)
  return value === null ? null : Number(value)
}

/**
 * Blocks of a region the reading anchors on, in order: its direct children,
 * a block list standing for its own top-level blocks (scene heading, paragraphs, callouts…).
 */
export function anchorBlocks(region: Element): Element[] {
  return [...region.children].flatMap((child) => (child.matches(BLOCK_LIST_SELECTOR) ? [...child.children] : [child]))
}
