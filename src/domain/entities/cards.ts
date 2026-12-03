import type { Npc } from '../preparation'
import type { EntitySheet, VaultModel, VaultSession } from '../vault'
import { linkName } from './links'
import type { EntityCard, EntityCards, EntityKind, SessionEntities } from './model'
import { sessionEntities } from './session'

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
