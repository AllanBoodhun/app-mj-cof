// Inline part of the preparation model (AD-4, AD-6): text, emphasis, links.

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
