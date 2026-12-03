import type { CalloutKind, GENERIC_CALLOUT_KIND } from '../glossary'
import type { Inline } from './inlineModel'

// Block part of the preparation model (AD-4, AD-6): paragraphs, lists, tables, callouts.

export interface Paragraph {
  type: 'paragraph'
  children: Inline[]
}

export interface ListItem {
  /** Task list state, null for a plain item. */
  checked: boolean | null
  blocks: Block[]
}

export interface List {
  type: 'list'
  ordered: boolean
  start: number | null
  items: ListItem[]
}

export type CellAlign = 'left' | 'right' | 'center' | null

/** GFM table; the first row is the header. */
export interface Table {
  type: 'table'
  align: CellAlign[]
  rows: Inline[][][]
}

export interface Code {
  type: 'code'
  lang: string | null
  value: string
}

export interface ThematicBreak {
  type: 'thematicBreak'
}

/** A `###` (or deeper) heading: a free sub-section inside a scene. */
export interface Subheading {
  type: 'subheading'
  depth: number
  children: Inline[]
  line?: number
}

/** A plain blockquote, i.e. one that is not a callout. */
export interface Quote {
  type: 'quote'
  blocks: Block[]
}

/** Obsidian callout `> [!type]± Title` (AD-4). */
export interface Callout {
  type: 'callout'
  kind: CalloutKind | typeof GENERIC_CALLOUT_KIND
  /** Type as written, e.g. `Règle` or `astuce`. */
  rawKind: string
  title: Inline[]
  /** `-` → true (folded), `+` → false (foldable, open), no sign → null. */
  folded: boolean | null
  blocks: Block[]
  line?: number
}

export type Block = Paragraph | List | Table | Code | ThematicBreak | Subheading | Quote | Callout
