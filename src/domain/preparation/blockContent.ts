import { entityKey } from '../names'
import type { Report } from './blocks'
import { inlineLinks, inlineText } from './inline'
import type { Block, Npc, WikiLink } from './model'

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

/** First non-blank line of text of the blocks, on one line; empty when they hold no text. */
export function firstLine(blocks: readonly Block[]): string {
  for (const block of blocks) {
    let text = ''
    if (block.type === 'paragraph' || block.type === 'subheading') text = inlineText(block.children)
    else if (block.type === 'list') text = firstLine(block.items.flatMap((item) => item.blocks))
    else if (block.type === 'quote' || block.type === 'callout') text = firstLine(block.blocks)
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
