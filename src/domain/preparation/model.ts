import type { Block } from './blockModel'
import type { WikiLink } from './inlineModel'

// Domain model of a preparation (AD-4, AD-6). It is a whitelist: no raw HTML,
// no remote image, only `https:` and `mailto:` external links. The interface
// only has to display it. Inline and block types live next door.

export type * from './inlineModel'
export type * from './blockModel'

export interface Diagnostic {
  message: string
  line?: number
}

/** A character introduced by a `pnj` callout. */
export interface Npc {
  /** Exact name: the callout title as plain text. */
  name: string
  /** Entity key of the name (AD-6). */
  key: string
  /** First line of the callout content, as plain text. */
  summary: string
  /** Content of the callout, shown as the card of a character without sheet. */
  blocks: Block[]
  line?: number
}

export interface Scene {
  title: string
  /** 1-based rank of the scene in the whole preparation, across parts. */
  number: number
  line?: number
  blocks: Block[]
  /** Every `[[…]]` of the scene, title included, in reading order. */
  links: WikiLink[]
  /** Characters of the `pnj` callouts of the scene, in reading order. */
  npcs: Npc[]
}

export interface Part {
  title: string
  /** True for the part created for `##` scenes found before any `#`. */
  implicit: boolean
  line?: number
  /** Content between the `#` heading and its first scene. */
  blocks: Block[]
  scenes: Scene[]
}

export interface Preparation {
  /** YAML properties as read; checked against AD-5 by diagnostics only. */
  properties: Record<string, unknown>
  /** Content written before the first `#` or `##`. */
  preamble: Block[]
  parts: Part[]
  /** Every `[[…]]` of the file, in reading order. */
  links: WikiLink[]
  /** Every `pnj` character of the file (preamble and parts included), in reading order. */
  npcs: Npc[]
}

export interface PreparationAnalysis {
  preparation: Preparation
  diagnostics: Diagnostic[]
}
