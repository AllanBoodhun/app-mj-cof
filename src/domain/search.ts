// Search by name (AD-6): an in-memory MiniSearch index, rebuilt from the cards of
// each snapshot and never kept on the device (AD-8).
import type { EntityCard, EntityKind, EntityOrigin, PlaceLinks } from './entities'
import { bestFirst, matchIndex, MAX_HITS } from './matching'

/** A card the search found: what the result list shows, and the key that opens it. */
export interface NameHit {
  key: string
  name: string
  kind: EntityKind
  /** Where the name comes from, and its excerpt, when the card tells it. */
  origin?: EntityOrigin
  /** For a place: its linked PNJ and its sessions, when the card tells them. */
  place?: PlaceLinks
}

/** At most this many results: the list stays short enough to read at a glance. */
export const MAX_NAME_HITS = MAX_HITS

/**
 * Builds a name search over `cards`. A query matches the names that hold a word
 * starting with each of its words (no fuzzy match). Results: best score first,
 * then by name (`fr`), then by key, so that the same query always gives the same
 * order; at most `MAX_NAME_HITS`. An empty or blank query finds nothing. Each
 * hit has a kind: the interface groups them by kind, in this order within a group.
 */
export function nameSearch(cards: Iterable<EntityCard>): (query: string) => NameHit[] {
  const byKey = new Map<string, EntityCard>()
  for (const card of cards) if (!byKey.has(card.key)) byKey.set(card.key, card)
  const find = matchIndex(['name'], [...byKey.values()].map(({ key, name }) => ({ id: key, name })))
  return (query) => {
    const found = find(query).flatMap(({ id, score }) => {
      const card = byKey.get(id)
      return card ? [{ score, card, name: card.name, key: card.key }] : []
    })
    return bestFirst(found, (a, b) => b.score - a.score).map(({ card: { key, name, kind, origin, place } }) => ({
      key,
      name,
      kind,
      ...(origin ? { origin } : {}),
      ...(place ? { place } : {}),
    }))
  }
}
