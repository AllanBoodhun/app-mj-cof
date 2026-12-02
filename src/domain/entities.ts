import { ATTACHMENT_EXTENSIONS, GRIMOIRE_DIR, MARKDOWN_EXTENSION, SESSION_FILES } from './glossary'
import { entityKey, sameName } from './names'
import { inlineText, type Block, type Npc, type Scene, type WikiLink } from './preparation'
import { inlineLinks } from './preparation/inline'
import type { EntitySheet, SheetMeta, VaultModel, VaultSession } from './vault'

/** Kind of an entity of the session panel, in the order of its groups. */
export type EntityKind = 'pc' | 'npc' | 'place' | 'faction' | 'mentioned'

/** Groups of the session panel, in display order (PJ, PNJ, lieux, factions, aussi cités). */
export const ENTITY_KINDS: readonly EntityKind[] = ['pc', 'npc', 'place', 'faction', 'mentioned']

/** Identity of a scene (Consistency Conventions): 1-based part rank, 1-based scene rank in its part, title. */
export interface SceneKey {
  part: number
  scene: number
  title: string
}

/** A character, place, faction or name of the session (AD-6). */
export interface SessionEntity {
  /** Entity key (AD-6): two mentions with the same key are the same entity. */
  key: string
  /** Name of the sheet, else of the `pnj` callout, else of the link target. */
  name: string
  kind: EntityKind
  /** One-line summary: the sheet `resume`, else the first line of a `pnj` callout. */
  summary?: string
  /** Scenes of the preparation where the entity appears, by `sceneId`. */
  sceneKeys: string[]
}

export interface EntityGroup {
  kind: EntityKind
  /** Sorted by name (`fr`). */
  entities: SessionEntity[]
}

export interface SceneEntities {
  key: SceneKey
  /** `sceneId(key)`. */
  id: string
  /** Keys of the entities that appear in the scene, in reading order. */
  entityKeys: string[]
}

export interface SessionEntities {
  /** All five groups, in `ENTITY_KINDS` order, empty ones included. */
  groups: EntityGroup[]
  /** Each scene of the preparation, in reading order, with its entities. */
  scenes: SceneEntities[]
}

/** Stable text form of a scene key. */
export function sceneId({ part, scene, title }: SceneKey): string {
  return `${part}/${scene}/${title}`
}

const SESSION_FILE_KEYS = new Set(SESSION_FILES.map((file) => entityKey(file.slice(0, -MARKDOWN_EXTENSION.length))))
const ATTACHMENTS = new Set<string>(ATTACHMENT_EXTENSIONS)

interface LinkName {
  key: string
  name: string
  /** True when the link is written as a path into `Grimoire/`. */
  inGrimoire: boolean
  /** True when the name ends with an attachment extension (`.pdf`, `.png`…). */
  attachment: boolean
}

/**
 * Name a link points to: the last segment of its target, without `#section`
 * nor `.md`. Null for an empty link or a session file.
 */
export function linkName(target: string): LinkName | null {
  const segments = target.normalize('NFC').split('#')[0].split('/').map((s) => s.trim()).filter(Boolean)
  let name = segments.at(-1) ?? ''
  if (name.toLowerCase().endsWith(MARKDOWN_EXTENSION)) name = name.slice(0, -MARKDOWN_EXTENSION.length).trim()
  const key = entityKey(name)
  if (!key || SESSION_FILE_KEYS.has(key)) return null
  const extension = /\.([^.\s]+)$/.exec(name)?.[1]?.toLowerCase()
  return {
    key,
    name: name.replace(/\s+/g, ' '),
    inGrimoire: segments.slice(0, -1).some((s) => sameName(s, GRIMOIRE_DIR)),
    attachment: extension !== undefined && ATTACHMENTS.has(extension),
  }
}

/** What a text says of an entity: a link or a `pnj` callout. */
type Mention = { type: 'link'; link: WikiLink } | { type: 'npc'; npc: Npc }

const linkMentions = (links: readonly WikiLink[]): Mention[] => links.map((link) => ({ type: 'link', link }))

/**
 * Mentions of blocks in reading order. Walks the blocks as `blockLinks` and
 * `blockNpcs` do, so `npcs` (the `pnj` callouts of these blocks, in order)
 * are met one by one: only the outermost callouts outside other callouts.
 */
function blockMentions(blocks: readonly Block[], npcs: Npc[], npcsAllowed = true): Mention[] {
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
function sceneMentions(scene: Scene): Mention[] {
  const body = blockMentions(scene.blocks, [...scene.npcs])
  const titleLinks = scene.links.length - body.filter((m) => m.type === 'link').length
  return [...linkMentions(scene.links.slice(0, Math.max(0, titleLinks))), ...body]
}

const byName = (a: SessionEntity, b: SessionEntity) => a.name.localeCompare(b.name, 'fr')

/**
 * Entities of a session (AD-6): every PJ of the adventure, then the sheets,
 * `pnj` callouts and names its preparation and report mention, grouped for
 * the session panel, plus the entities of each scene of the preparation.
 */
export function sessionEntities(model: VaultModel, session: VaultSession): SessionEntities {
  const sheets = new Map<string, EntitySheet>()
  for (const sheet of model.sheets) if (!sheets.has(sheet.key)) sheets.set(sheet.key, sheet)
  const rules = new Set(model.ruleKeys)
  const entities = new Map<string, SessionEntity>()
  const preparation = session.preparation?.preparation

  const fromSheet = (sheet: EntitySheet): SessionEntity => ({
    key: sheet.key,
    name: sheet.name,
    kind: sheet.kind,
    ...(sheet.summary ? { summary: sheet.summary } : {}),
    sceneKeys: [],
  })
  for (const sheet of sheets.values()) if (sheet.kind === 'pc') entities.set(sheet.key, fromSheet(sheet))

  // Every `pnj` callout of the session first, so that a link resolves the same way whatever the scene order.
  for (const { key, name, summary } of [...(preparation?.npcs ?? []), ...(session.report?.npcs ?? [])]) {
    const sheet = sheets.get(key)
    const entity = entities.get(key) ?? (sheet ? fromSheet(sheet) : { key, name, kind: 'npc' as const, sceneKeys: [] })
    if (!entity.summary && summary) entity.summary = summary
    entities.set(key, entity)
  }

  /** Records a mention and returns the key of its entity, or null when it names none. */
  function record(mention: Mention): string | null {
    if (mention.type === 'npc') return mention.npc.key
    const target = linkName(mention.link.target)
    if (!target || target.inGrimoire) return null
    if (entities.has(target.key)) return target.key
    // Sheets first: a sheet of the adventure wins over a rule or an attachment of the same name.
    const sheet = sheets.get(target.key)
    if (sheet) entities.set(target.key, fromSheet(sheet))
    else if (target.attachment || rules.has(target.key)) return null
    else entities.set(target.key, { key: target.key, name: target.name, kind: 'mentioned', sceneKeys: [] })
    return target.key
  }

  const scenes: SceneEntities[] = []
  for (const [p, part] of (preparation?.parts ?? []).entries()) {
    for (const [s, scene] of part.scenes.entries()) {
      const key = { part: p + 1, scene: s + 1, title: scene.title }
      const id = sceneId(key)
      const entityKeys: string[] = []
      for (const mention of sceneMentions(scene)) {
        const found = record(mention)
        if (found === null || entityKeys.includes(found)) continue
        entityKeys.push(found)
        entities.get(found)?.sceneKeys.push(id)
      }
      scenes.push({ key, id, entityKeys })
    }
  }
  // The rest of the preparation (preamble, part introductions) and the report count for the session only.
  for (const mention of linkMentions([...(preparation?.links ?? []), ...(session.report?.links ?? [])])) record(mention)

  const all = [...entities.values()]
  return {
    groups: ENTITY_KINDS.map((kind) => ({ kind, entities: all.filter((e) => e.kind === kind).sort(byName) })),
    scenes,
  }
}

/** What the session panel shows of an entity when it is opened (lot 9). */
export interface EntityCard {
  key: string
  name: string
  kind: EntityKind
  /** True when the entity has a sheet in the adventure. */
  hasSheet: boolean
  /** The sheet `resume`; absent for a `pnj` callout, whose content is the body. */
  summary?: string
  /** `statut`, `faction` and `lieu` of the sheet. */
  meta: SheetMeta[]
  /** Body of the sheet, else content of the first `pnj` callout of the session, else empty. */
  blocks: Block[]
  /** For an entity without sheet: titles of the scenes that cite it, in reading order. */
  sceneTitles: string[]
}

/** Cards of a session by entity key, and how a `[[…]]` link reaches one of them. */
export interface EntityCards {
  cards: Map<string, EntityCard>
  /** Key of the card a link target opens, or null when it names none (rule, attachment, session file…). */
  resolve: (target: string) => string | null
}

/**
 * Every card a session can open (AD-6): its entities, as the panel lists
 * them, and every sheet of the adventure, cited in the session or not.
 */
export function entityCards(
  model: VaultModel,
  session: VaultSession,
  entities: SessionEntities = sessionEntities(model, session),
): EntityCards {
  const sheets = new Map<string, EntitySheet>()
  for (const sheet of model.sheets) if (!sheets.has(sheet.key)) sheets.set(sheet.key, sheet)
  const npcs = new Map<string, Npc>()
  for (const npc of [...(session.preparation?.preparation.npcs ?? []), ...(session.report?.npcs ?? [])]) {
    if (!npcs.has(npc.key)) npcs.set(npc.key, npc)
  }
  const sceneTitles = new Map(entities.scenes.map((scene) => [scene.id, scene.key.title]))

  const cards = new Map<string, EntityCard>()
  const fromSheet = (sheet: EntitySheet, kind: EntityKind = sheet.kind): EntityCard => ({
    key: sheet.key,
    name: sheet.name,
    kind,
    hasSheet: true,
    ...(sheet.summary ? { summary: sheet.summary } : {}),
    meta: sheet.meta,
    blocks: sheet.blocks,
    sceneTitles: [],
  })
  for (const entity of entities.groups.flatMap((group) => group.entities)) {
    const sheet = sheets.get(entity.key)
    const npc = npcs.get(entity.key)
    if (sheet) cards.set(entity.key, fromSheet(sheet, entity.kind))
    else {
      cards.set(entity.key, {
        key: entity.key,
        name: entity.name,
        kind: entity.kind,
        hasSheet: false,
        meta: [],
        blocks: npc?.blocks ?? [],
        sceneTitles: entity.sceneKeys.flatMap((id) => sceneTitles.get(id) ?? []),
      })
    }
  }
  for (const sheet of sheets.values()) if (!cards.has(sheet.key)) cards.set(sheet.key, fromSheet(sheet))

  return {
    cards,
    resolve(target) {
      const name = linkName(target)
      if (!name || name.inGrimoire) return null
      return cards.has(name.key) ? name.key : null
    },
  }
}

/** Card of one entity of a session, or null when the session can open none under this key. */
export function entityCard(model: VaultModel, session: VaultSession, key: string): EntityCard | null {
  return entityCards(model, session).cards.get(key) ?? null
}
