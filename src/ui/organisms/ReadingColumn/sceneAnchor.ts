const ATTRIBUTE = 'data-scene'

/** Attribute that marks the section of a scene, by its 1-based rank in the session. */
export function sceneAnchor(number: number): Record<string, string> {
  return { [ATTRIBUTE]: String(number) }
}

/** Selector of the section of a scene, for the page that scrolls the reading column. */
export function sceneSelector(number: number): string {
  return `[${ATTRIBUTE}="${number}"]`
}
