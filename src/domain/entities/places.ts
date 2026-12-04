import { inlineLinks, type Block, type Npc, type WikiLink } from '../preparation'
import type { EntitySheet, VaultModel } from '../vault'
import { linkName } from './links'
import { blockMentions } from './mentions'
import type { EntityAppearance, PlaceLinks } from './model'
import { sessionEntities } from './session'

/** Keys the links of a body and of its properties name; Grimoire and attachments left out. */
function linkedKeys(blocks: readonly Block[], links: readonly WikiLink[] = []): Set<string> {
  const keys = new Set<string>()
  const all = [...blockMentions(blocks, [], false).flatMap((mention) => (mention.type === 'link' ? [mention.link] : [])), ...links]
  for (const link of all) {
    const name = linkName(link.target)
    if (name && !name.inGrimoire && !name.attachment) keys.add(name.key)
  }
  return keys
}

const sheetKeys = (sheet: EntitySheet) => linkedKeys(sheet.blocks, sheet.meta.flatMap((meta) => inlineLinks(meta.value)))

/**
 * PNJ and sessions of each place sheet of the adventure (AD-6), by place key.
 * A PNJ (an entity of kind PNJ in the `appearances`) is linked to a place when
 * a scene of a preparation holds both, when its sheet (body, `statut` /
 * `faction` / `lieu`) or one of its `pnj` callouts, in any session, links the
 * place, or when the sheet of the place (body, properties) links the PNJ.
 * The sessions of a place are those whose entities hold it, the most recent
 * first. Built at each snapshot, never kept on the device (AD-8).
 */
export function placeLinks(model: VaultModel, appearances: ReadonlyMap<string, EntityAppearance>): Map<string, PlaceLinks> {
  const places = new Map<string, EntitySheet>()
  for (const sheet of model.sheets) if (sheet.kind === 'place' && !places.has(sheet.key)) places.set(sheet.key, sheet)
  const npcs = new Map<string, string>()
  for (const appearance of appearances.values()) if (appearance.kind === 'npc') npcs.set(appearance.key, appearance.name)

  const linked = new Map<string, Set<string>>([...places.keys()].map((key) => [key, new Set<string>()]))
  const sessions = new Map<string, PlaceLinks['sessions']>([...places.keys()].map((key) => [key, []]))
  const link = (place: string, npc: string) => {
    if (npcs.has(npc)) linked.get(place)?.add(npc)
  }
  /** Links the places that `keys` holds to the PNJ `npc`. */
  const fromNpc = (npc: string, keys: Iterable<string>) => {
    for (const key of keys) if (places.has(key)) link(key, npc)
  }

  for (const session of [...model.sessions].reverse()) {
    const { groups, scenes } = sessionEntities(model, session)
    for (const entity of groups.flatMap((group) => group.entities)) {
      if (places.has(entity.key)) sessions.get(entity.key)?.push({ number: session.number, title: session.title })
    }
    for (const { entityKeys } of scenes) {
      for (const place of entityKeys) if (places.has(place)) for (const npc of entityKeys) link(place, npc)
    }
    const callouts: Npc[] = [...(session.preparation?.preparation.npcs ?? []), ...(session.report?.npcs ?? [])]
    for (const npc of callouts) if (npcs.has(npc.key)) fromNpc(npc.key, linkedKeys(npc.blocks))
  }
  for (const sheet of model.sheets) {
    if (sheet.kind === 'npc' && npcs.has(sheet.key)) fromNpc(sheet.key, sheetKeys(sheet))
  }
  for (const [key, sheet] of places) for (const npc of sheetKeys(sheet)) link(key, npc)

  const result = new Map<string, PlaceLinks>()
  for (const key of places.keys()) {
    const found = [...(linked.get(key) ?? [])].map((npc) => ({ key: npc, name: npcs.get(npc) ?? npc }))
    found.sort((a, b) => a.name.localeCompare(b.name, 'fr') || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    result.set(key, { npcs: found, sessions: sessions.get(key) ?? [] })
  }
  return result
}
