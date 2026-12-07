import { entityKey } from '../names'
import type { Report } from './blocks'
import { inlineLinks, inlineText, inlineTextWith, type ShowLink } from './inline'
import type { Block, Inline, Npc, WikiLink } from './model'

// What the analysis gathers from converted blocks: their links and their characters.

/** Every wikilink of the blocks, in reading order. */
export function blockLinks(blocks: readonly Block[]): WikiLink[] {
  return blocks.flatMap((block): WikiLink[] => {
    switch (block.type) {
      case 'paragraph':
      case 'subheading':
        return inlineLinks(block.children)
      case 'list':
        return block.items.flatMap((item) => blockLinks(item.blocks))
      case 'table':
        return block.rows.flatMap((row) => row.flatMap(inlineLinks))
      case 'quote':
        return blockLinks(block.blocks)
      case 'callout':
        return [...inlineLinks(block.title), ...blockLinks(block.blocks)]
      default:
        return []
    }
  })
}

/** How `firstLine` reads: how a wikilink shows, and how the first row of a table reads (by default a table does not count). */
export interface LineReading {
  showLink?: ShowLink
  tables?: (row: readonly Inline[][]) => string
}

/**
 * First non-blank line of text of the blocks, on one line; empty when they hold no text.
 * Lists, quotes and callouts are read inside; the first row of a table counts with `tables` only.
 */
export function firstLine(blocks: readonly Block[], reading: LineReading = {}): string {
  for (const block of blocks) {
    let text = ''
    if (block.type === 'paragraph' || block.type === 'subheading') text = inlineTextWith(block.children, reading.showLink)
    else if (block.type === 'table' && reading.tables) text = block.rows[0] ? reading.tables(block.rows[0]) : ''
    else if (block.type === 'list') text = firstLine(block.items.flatMap((item) => item.blocks), reading)
    else if (block.type === 'quote' || block.type === 'callout') text = firstLine(block.blocks, reading)
    const line = text.split('\n').find((l) => l.trim() !== '')
    if (line) return line.replace(/\s+/g, ' ').trim()
  }
  return ''
}

/**
 * Characters of the `pnj` callouts of the blocks. Only the outermost callout
 * gives a type (AD-4), so callouts nested in another callout are not read.
 */
export function blockNpcs(blocks: readonly Block[], report: Report): Npc[] {
  return blocks.flatMap((block): Npc[] => {
    switch (block.type) {
      case 'list':
        return block.items.flatMap((item) => blockNpcs(item.blocks, report))
      case 'quote':
        return blockNpcs(block.blocks, report)
      case 'callout': {
        if (block.kind !== 'pnj') return []
        const name = inlineText(block.title).replace(/\s+/g, ' ').trim()
        if (!name) {
          report({ message: 'Encadré pnj sans nom', line: block.line })
          return []
        }
        return [{ name, key: entityKey(name), summary: firstLine(block.blocks), blocks: block.blocks, line: block.line }]
      }
      default:
        return []
    }
  })
}
