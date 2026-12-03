import { inlineLinks, inlineText, type Block, type Inline, type Npc, type Scene, type WikiLink } from '../preparation'
import { CELL_SEPARATOR, titleText } from './excerpt'

/**
 * What a text says of an entity: a link or a `pnj` callout. A link keeps, when known,
 * the inlines of the block that carries it (paragraph, list item, table row, heading).
 */
export type Mention = { type: 'link'; link: WikiLink; context?: readonly Inline[] } | { type: 'npc'; npc: Npc }

export const linkMentions = (links: readonly WikiLink[], context?: readonly Inline[]): Mention[] =>
  links.map((link) => (context ? { type: 'link', link, context } : { type: 'link', link }))

/**
 * Mentions of blocks in reading order. Walks the blocks as `blockLinks` and
 * `blockNpcs` do, so `npcs` (the `pnj` callouts of these blocks, in order)
 * are met one by one: only the outermost callouts outside other callouts.
 */
export function blockMentions(blocks: readonly Block[], npcs: Npc[], npcsAllowed = true): Mention[] {
  return blocks.flatMap((block): Mention[] => {
    switch (block.type) {
      case 'paragraph':
      case 'subheading':
        return linkMentions(inlineLinks(block.children), block.children)
      case 'list':
        return block.items.flatMap((item) => blockMentions(item.blocks, npcs, npcsAllowed))
      case 'table':
        return block.rows.flatMap((row) =>
          linkMentions(
            row.flatMap(inlineLinks),
            row.flatMap((cell, index) => (index === 0 ? cell : [CELL_SEPARATOR, ...cell])),
          ),
        )
      case 'quote':
        return blockMentions(block.blocks, npcs, npcsAllowed)
      case 'callout': {
        const named = block.kind === 'pnj' && npcsAllowed && inlineText(block.title).trim() !== ''
        const npc = named ? npcs.shift() : undefined
        return [
          ...(npc ? [{ type: 'npc' as const, npc }] : []),
          ...linkMentions(inlineLinks(block.title), block.title),
          ...blockMentions(block.blocks, npcs, false),
        ]
      }
      default:
        return []
    }
  })
}

/** Mentions of a scene in reading order: the links of its title, then those of its blocks. */
export function sceneMentions(scene: Scene): Mention[] {
  const body = blockMentions(scene.blocks, [...scene.npcs])
  const titleLinks = scene.links.length - body.filter((m) => m.type === 'link').length
  const links = scene.links.slice(0, Math.max(0, titleLinks))
  const title: Inline[] = [{ type: 'text', value: titleText(scene.title, links) }]
  return [...linkMentions(links, title), ...body]
}
