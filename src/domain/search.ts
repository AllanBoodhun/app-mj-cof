// Search by name (AD-6): an in-memory MiniSearch index, rebuilt from the cards of
// each snapshot and never kept on the device (AD-8).
import MiniSearch from 'minisearch'
import type { EntityCard, EntityKind, EntityOrigin, PlaceLinks } from './entities'
import { entityKey } from './names'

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
export const MAX_NAME_HITS = 20

interface NameDoc {
  id: string
  name: string
}

/** Each word compares by its entity key: accents, case and Unicode form do not count. */
const processTerm = (term: string) => entityKey(term) || null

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
  const index = new MiniSearch<NameDoc>({ fields: ['name'], processTerm })
  index.addAll([...byKey.values()].map(({ key, name }) => ({ id: key, name })))
  return (query) => {
    if (!query.trim()) return []
    return index
      .search(query, { prefix: true, combineWith: 'AND' })
      .flatMap((result) => {
        const card = byKey.get(result.id as string)
        return card ? [{ score: result.score, card }] : []
      })
      .sort((a, b) => b.score - a.score || a.card.name.localeCompare(b.card.name, 'fr') || (a.card.key < b.card.key ? -1 : a.card.key > b.card.key ? 1 : 0))
      .slice(0, MAX_NAME_HITS)
      .map(({ card: { key, name, kind, origin, place } }) => ({ key, name, kind, ...(origin ? { origin } : {}), ...(place ? { place } : {}) }))
  }
}
