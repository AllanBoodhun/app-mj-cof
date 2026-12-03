import { inlineText, type Block, type Npc, type Scene, type WikiLink } from '../preparation'
import { inlineLinks } from '../preparation/inline'

/** What a text says of an entity: a link or a `pnj` callout. */
export type Mention = { type: 'link'; link: WikiLink } | { type: 'npc'; npc: Npc }

export const linkMentions = (links: readonly WikiLink[]): Mention[] => links.map((link) => ({ type: 'link', link }))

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
        return linkMentions(inlineLinks(block.children))
      case 'list':
        return block.items.flatMap((item) => blockMentions(item.blocks, npcs, npcsAllowed))
      case 'table':
        return linkMentions(block.rows.flatMap((row) => row.flatMap(inlineLinks)))
      case 'quote':
        return blockMentions(block.blocks, npcs, npcsAllowed)
      case 'callout': {
        const named = block.kind === 'pnj' && npcsAllowed && inlineText(block.title).trim() !== ''
        const npc = named ? npcs.shift() : undefined
        return [
          ...(npc ? [{ type: 'npc' as const, npc }] : []),
          ...linkMentions(inlineLinks(block.title)),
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
  return [...linkMentions(scene.links.slice(0, Math.max(0, titleLinks))), ...body]
}
