import type { CalloutKind, GENERIC_CALLOUT_KIND } from '../glossary'

// Domain model of a preparation (AD-4, AD-6). It is a whitelist: no raw HTML,
// no remote image, only `https:` and `mailto:` external links. The interface
// only has to display it.

export interface Diagnostic {
  message: string
  line?: number
}

export interface Text {
  type: 'text'
  value: string
}

export interface Strong {
  type: 'strong'
  children: Inline[]
}

export interface Emphasis {
  type: 'emphasis'
  children: Inline[]
}

export interface InlineCode {
  type: 'inlineCode'
  value: string
}

export interface Break {
  type: 'break'
}

/** Link to the outside world; `href` is always `https:` or `mailto:`. */
export interface ExternalLink {
  type: 'externalLink'
  href: string
  children: Inline[]
}

/** `[[target]]`, `[[target|alias]]` or `![[target]]` (shown as a link). */
export interface WikiLink {
  type: 'wikiLink'
  target: string
  alias?: string
  embed: boolean
}

export type Inline = Text | Strong | Emphasis | InlineCode | Break | ExternalLink | WikiLink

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
