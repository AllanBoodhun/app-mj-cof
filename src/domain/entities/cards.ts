import type { Npc } from '../preparation'
import type { EntitySheet, VaultModel, VaultSession } from '../vault'
import { linkName } from './links'
import type { EntityAppearance, EntityCard, EntityCards, EntityKind, PlaceLinks, SessionEntities } from './model'
import { sessionEntities } from './session'

/**
 * Every card a session can open (AD-6): its entities, as the panel lists
 * them, and every sheet of the adventure, cited in the session or not. Given
 * the `appearances` of the adventure, each card also tells its origin (a card
 * without sheet takes the kind of the adventure, and its callout when it has
 * no content in the session), and
 * each name without sheet cited by another session gets a card: the content
 * of its most recent `pnj` callout, no scene. A link of the session text
 * resolves as without them. Given the `places` of the adventure, each place
 * card also tells its linked PNJ and its sessions.
 */
export function entityCards(
  model: VaultModel,
  session: VaultSession,
  entities: SessionEntities = sessionEntities(model, session),
  appearances?: ReadonlyMap<string, EntityAppearance>,
  places?: ReadonlyMap<string, PlaceLinks>,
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
  const linked = new Set(cards.keys())

  for (const appearance of appearances?.values() ?? []) {
    const card = cards.get(appearance.key)
    if (card) {
      card.origin = appearance.origin
      // A name without sheet has the kind of the adventure (a `pnj` callout elsewhere), and its content when it has none here.
      if (!card.hasSheet) {
        card.kind = appearance.kind
        if (card.blocks.length === 0) card.blocks = appearance.blocks
      }
    } else {
      const { key, name, kind, hasSheet, origin, blocks } = appearance
      cards.set(key, { key, name, kind, hasSheet, meta: [], blocks, sceneTitles: [], origin })
    }
  }

  for (const [key, place] of places ?? []) {
    const card = cards.get(key)
    if (card?.kind === 'place') card.place = place
  }

  return {
    cards,
    resolve(target) {
      const name = linkName(target)
      if (!name || name.inGrimoire) return null
      return linked.has(name.key) ? name.key : null
    },
  }
}
