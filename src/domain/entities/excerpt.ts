// Excerpts of the search (AD-6): the plain text of a block, as read, around a name.
import { entityKey } from '../names'
import type { Block, Inline, WikiLink } from '../preparation'
import { linkName } from './links'
import type { ExcerptPart } from './model'

/** At most this many characters in an excerpt, ellipses included. */
export const MAX_EXCERPT_LENGTH = 160
const ELLIPSIS = '…'

/** Text a wikilink shows: its alias, else the name it points to. */
export const linkText = (link: WikiLink) => link.alias ?? linkName(link.target)?.name ?? link.target

/** Plain text of inlines, as read: a wikilink shows its alias, else the name it points to. */
export function plainText(nodes: readonly Inline[]): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case 'text':
        case 'inlineCode':
          return node.value
        case 'break':
          return '\n'
        case 'wikiLink':
          return linkText(node)
        default:
          return plainText(node.children)
      }
    })
    .join('')
}

/** Between two cells of a table row, in the plain text of the row. */
export const CELL_SEPARATOR: Inline = { type: 'text', value: ' · ' }

/** Plain text of a table row: its cells joined by `CELL_SEPARATOR`. */
export const rowText = (row: readonly Inline[][]) => plainText(row.flatMap((cell, index) => (index === 0 ? cell : [CELL_SEPARATOR, ...cell])))

/**
 * Text of a title (`#` or `##`, as `inlineText` made it) as read: each of its
 * links without alias shows the name it points to instead of its target.
 */
export function titleText(title: string, links: readonly WikiLink[]): string {
  let text = title
  let from = 0
  for (const link of links) {
    if (link.alias) continue
    const at = text.indexOf(link.target, from)
    if (at === -1) continue
    const shown = linkText(link)
    text = text.slice(0, at) + shown + text.slice(at + link.target.length)
    from = at + shown.length
  }
  return text
}

/**
 * First non-blank line of text of blocks, as read (`plainText`): the first row
 * of a table counts; lists, quotes and callouts are read inside.
 */
export function firstPlainLine(blocks: readonly Block[]): string {
  for (const block of blocks) {
    let text = ''
    if (block.type === 'paragraph' || block.type === 'subheading') text = plainText(block.children)
    else if (block.type === 'table') text = block.rows[0] ? rowText(block.rows[0]) : ''
    else if (block.type === 'list') text = firstPlainLine(block.items.flatMap((item) => item.blocks))
    else if (block.type === 'quote' || block.type === 'callout') text = firstPlainLine(block.blocks)
    const line = text.split('\n').find((l) => l.trim() !== '')
    if (line) return line.replace(/\s+/g, ' ').trim()
  }
  return ''
}

/** Range of `text` whose entity key is `key` (accents, case and Unicode form do not count), or null. */
function findKey(text: string, key: string): [number, number] | null {
  if (!key) return null
  let folded = ''
  /** Index in `text` of each code unit of `folded`, then the end of `text`. */
  const at: number[] = []
  let offset = 0
  for (const char of text) {
    const fold = char.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr')
    folded += fold
    for (let unit = 0; unit < fold.length; unit += 1) at.push(offset)
    offset += char.length
  }
  at.push(text.length)
  const start = folded.indexOf(key)
  return start < 0 ? null : [at[start], at[start + key.length]]
}

/** `text` cut into pieces, the piece in `range` marked as the name. */
function pieces(text: string, range: [number, number] | null): ExcerptPart[] {
  const parts: ExcerptPart[] = range
    ? [{ text: text.slice(0, range[0]) }, { text: text.slice(range[0], range[1]), name: true }, { text: text.slice(range[1]) }]
    : [{ text }]
  return parts.filter((part) => part.text !== '')
}

/**
 * Excerpt of a text around a name: on one line, at most `MAX_EXCERPT_LENGTH`
 * characters around the first of `names` found in it, cut at whole words with
 * ellipses, the name marked. Empty when the text is blank.
 */
export function excerpt(text: string, names: readonly string[]): ExcerptPart[] {
  const line = text.replace(/\s+/g, ' ').trim()
  if (!line) return []
  let range: [number, number] | null = null
  for (const name of names) {
    range = findKey(line, entityKey(name))
    if (range) break
  }
  if (line.length <= MAX_EXCERPT_LENGTH) return pieces(line, range)

  const room = MAX_EXCERPT_LENGTH - 2 * ELLIPSIS.length
  const [start, end] = range ?? [0, 0]
  let from = Math.max(0, Math.min(start - Math.floor((room - (end - start)) / 2), line.length - room))
  let to = Math.min(line.length, from + room)
  if (end - start > room) [from, to] = [start, start + room]
  // Whole words at both ends, as long as the name stays whole.
  if (from > 0 && line[from - 1] !== ' ') {
    const space = line.indexOf(' ', from)
    if (space !== -1 && space < start) from = space + 1
  }
  if (to < line.length && line[to] !== ' ') {
    const space = line.lastIndexOf(' ', to)
    if (space > Math.max(end, from)) to = space
  }
  const cut = line.slice(from, to).trimEnd()
  const parts = pieces(cut, range ? [Math.max(0, start - from), Math.min(cut.length, end - from)] : null)
  if (from > 0) parts.unshift({ text: ELLIPSIS })
  if (to < line.length) parts.push({ text: ELLIPSIS })
  // Adjacent plain pieces join: only the name stands apart.
  return parts.reduce<ExcerptPart[]>((out, part) => {
    const last = out[out.length - 1]
    if (last && !last.name && !part.name) last.text += part.text
    else out.push({ ...part })
    return out
  }, [])
}

