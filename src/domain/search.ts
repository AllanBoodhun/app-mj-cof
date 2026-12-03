// Search by name (AD-6): an in-memory MiniSearch index, rebuilt from the cards of
// each snapshot and never kept on the device (AD-8).
import MiniSearch from 'minisearch'
import type { EntityCard, EntityKind } from './entities'
import { entityKey } from './names'

/** A card the search found: what the result list shows, and the key that opens it. */
export interface NameHit {
  key: string
  name: string
  kind: EntityKind
}

/** At most this many results: the list stays short enough to read at a glance. */
export const MAX_NAME_HITS = 20

interface NameDoc extends NameHit {
  id: string
}

/** Each word compares by its entity key: accents, case and Unicode form do not count. */
const processTerm = (term: string) => entityKey(term) || null

/**
 * Builds a name search over `cards`. A query matches the names that hold a word
 * starting with each of its words (no fuzzy match). Results: best score first,
 * then by name (`fr`), then by key, so that the same query always gives the same
 * order; at most `MAX_NAME_HITS`. An empty or blank query finds nothing.
 */
export function nameSearch(cards: Iterable<EntityCard>): (query: string) => NameHit[] {
  const index = new MiniSearch<NameDoc>({ fields: ['name'], storeFields: ['key', 'name', 'kind'], processTerm })
  index.addAll([...cards].map(({ key, name, kind }) => ({ id: key, key, name, kind })))
  return (query) => {
    if (!query.trim()) return []
    return index
      .search(query, { prefix: true, combineWith: 'AND' })
      .map((result) => ({ score: result.score, key: result.key as string, name: result.name as string, kind: result.kind as EntityKind }))
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'fr') || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
      .slice(0, MAX_NAME_HITS)
      .map(({ key, name, kind }) => ({ key, name, kind }))
  }
}
