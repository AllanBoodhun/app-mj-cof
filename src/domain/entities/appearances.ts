import type { Block, Npc, Preparation, WikiLink } from '../preparation'
import type { EntitySheet, VaultModel, VaultSession } from '../vault'
import { excerpt, firstPlainLine, linkText, plainText, titleText } from './excerpt'
import { linkName } from './links'
import { blockMentions, linkMentions, sceneMentions, type Mention } from './mentions'
import type { EntityAppearance, EntityOrigin, SessionEntity, SessionFile } from './model'
import { sessionEntities } from './session'

/** A mention and the text of the block that carries it. */
interface Located {
  mention: Mention
  /** Plain text of the block; for a `pnj` callout, the first line of its content. */
  text: string
}

const textOf = (mention: Mention): string =>
  mention.type === 'npc' ? firstPlainLine(mention.npc.blocks) : mention.context ? plainText(mention.context) : ''

/**
 * Every mention of an analysed file in reading order: preamble, then each part
 * (the links of its title, its blocks, its scenes). The `pnj` callouts are met
 * in the order of `file.npcs`, as `blockMentions` expects.
 */
function fileMentions(file: Preparation): Located[] {
  const npcs = [...file.npcs]
  const preamble = blockMentions(file.preamble, npcs)
  const bodies = file.parts.map((part) => {
    const blocks = blockMentions(part.blocks, npcs)
    // The `pnj` callouts of the scenes come next in `file.npcs`: `sceneMentions` reads them from each scene.
    npcs.splice(0, part.scenes.reduce((count, scene) => count + scene.npcs.length, 0))
    return [...blocks, ...part.scenes.flatMap(sceneMentions)]
  })

  // The links of the part titles are the links of the file that no block nor scene holds.
  const owner = new Map<WikiLink, number>()
  for (const mention of preamble) if (mention.type === 'link') owner.set(mention.link, -1)
  for (const [index, body] of bodies.entries()) for (const mention of body) if (mention.type === 'link') owner.set(mention.link, index)
  const titleLinks = file.parts.map((): WikiLink[] => [])
  const pending: WikiLink[] = []
  let previous = -1
  const flush = (next: number) => {
    for (const link of pending) {
      const between = file.parts.slice(previous + 1, next + 1).findIndex((part) => part.title.includes(link.alias ?? link.target))
      titleLinks[between === -1 ? next : previous + 1 + between]?.push(link)
    }
    pending.length = 0
  }
  for (const link of file.links) {
    const part = owner.get(link)
    if (part === undefined) pending.push(link)
    else if (part !== previous) {
      flush(part)
      previous = part
    }
  }
  flush(file.parts.length - 1)

  const located = (mentions: Mention[]) => mentions.map((mention) => ({ mention, text: textOf(mention) }))
  return [
    ...located(preamble),
    ...file.parts.flatMap((part, index) => [
      ...located(linkMentions(titleLinks[index], [{ type: 'text', value: titleText(part.title, titleLinks[index]) }])),
      ...located(bodies[index]),
    ]),
  ]
}

interface Cited {
  entity: SessionEntity
  origin: Extract<EntityOrigin, { type: 'session' }>
  sessions: Set<number>
  npc?: Npc
}

/** The files of a session, the report first: it is written after the preparation. */
function sessionFiles(session: VaultSession): [SessionFile, Preparation][] {
  const files: [SessionFile, Preparation][] = []
  if (session.report) files.push(['report', session.report.content])
  if (session.preparation) files.push(['preparation', session.preparation.preparation])
  return files
}

/**
 * Every entity of the adventure (AD-6), by key: each sheet, with its summary
 * (else the first line of its body) as excerpt; each name a preparation or a
 * report cites, with the most recent session that cites it (in a session, the
 * report before the preparation; in a file, the first mention in reading
 * order), the text of that mention and the number of other sessions that cite
 * it. Kinds and exclusions are those of `sessionEntities`, session by session.
 */
export function adventureAppearances(model: VaultModel): Map<string, EntityAppearance> {
  const cited = new Map<string, Cited>()
  for (const session of [...model.sessions].reverse()) {
    const entities = new Map<string, SessionEntity>()
    for (const group of sessionEntities(model, session).groups) for (const entity of group.entities) entities.set(entity.key, entity)
    /** Key of the entity a mention names in this session, as `sessionEntities` records it. */
    const keyOf = (mention: Mention): string | null => {
      if (mention.type === 'npc') return mention.npc.key
      const target = linkName(mention.link.target)
      return target && !target.inGrimoire && entities.has(target.key) ? target.key : null
    }
    for (const [file, content] of sessionFiles(session)) {
      for (const { mention, text } of fileMentions(content)) {
        const key = keyOf(mention)
        const entity = key === null ? undefined : entities.get(key)
        if (key === null || !entity) continue
        let found = cited.get(key)
        if (!found) {
          const names = mention.type === 'link' ? [linkText(mention.link), entity.name] : [entity.name]
          const origin = { type: 'session' as const, sessionNumber: session.number, sessionTitle: session.title, file, excerpt: excerpt(text, names), otherSessions: 0 }
          found = { entity, origin, sessions: new Set() }
          cited.set(key, found)
        }
        // A `pnj` callout names the entity better than a link, in an older session too.
        if (found.entity.kind === 'mentioned' && entity.kind !== 'mentioned') found.entity = entity
        if (mention.type === 'npc' && !found.npc) found.npc = mention.npc
        found.sessions.add(session.number)
      }
    }
  }

  const appearances = new Map<string, EntityAppearance>()
  const fromSheet = (sheet: EntitySheet): EntityAppearance => ({
    key: sheet.key,
    name: sheet.name,
    kind: sheet.kind,
    hasSheet: true,
    origin: { type: 'sheet', excerpt: excerpt(sheet.summary ?? firstPlainLine(sheet.blocks), [sheet.name]) },
    blocks: [],
  })
  for (const sheet of model.sheets) if (!appearances.has(sheet.key)) appearances.set(sheet.key, fromSheet(sheet))
  for (const [key, { entity, origin, sessions, npc }] of cited) {
    if (appearances.has(key)) continue
    const blocks: Block[] = npc?.blocks ?? []
    appearances.set(key, {
      key,
      name: entity.name,
      kind: entity.kind,
      hasSheet: false,
      origin: { ...origin, otherSessions: sessions.size - 1 },
      blocks,
    })
  }
  return appearances
}
