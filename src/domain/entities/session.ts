import type { EntitySheet, VaultModel, VaultSession } from '../vault'
import { linkName } from './links'
import { linkMentions, sceneMentions, type Mention } from './mentions'
import type { EntityKind, SceneEntities, SceneKey, SessionEntities, SessionEntity } from './model'

/** Groups of the session panel, in display order (PJ, PNJ, lieux, factions, aussi cités). */
export const ENTITY_KINDS: readonly EntityKind[] = ['pc', 'npc', 'place', 'faction', 'mentioned']

/** Stable text form of a scene key. */
export function sceneId({ part, scene, title }: SceneKey): string {
  return `${part}/${scene}/${title}`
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
