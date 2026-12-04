import type { EntityCard } from '../domain/entities'
import { nameSearch, type NameHit } from '../domain/search'
import { sessionCards, sessionSearch, type SessionCard, type SessionHit } from '../domain/sessionSearch'
import type { VaultModel } from '../domain/vault'

/** A result of the Ctrl+K search: a name, or a session asked by its number. */
export type SearchHit = NameHit | SessionHit

/** The searches of a snapshot. Rebuilt with each snapshot, never kept on the device (AD-8). */
export interface AdventureSearch {
  /**
   * Cards whose name holds a word starting with each word of `query`, best first (at most 20), with their origin.
   * The index follows `cards`.
   */
  searchNames: (query: string) => NameHit[]
  /** A card for each session of the adventure, by key: its PNJ, places, factions and names, without the PJ. */
  sessionCards: ReadonlyMap<string, SessionCard>
  /** The names `searchNames` finds, then the sessions a query « séance N » asks for, in the order of the folders. */
  search: (query: string) => SearchHit[]
}

/** The searches over the entity `cards` and the sessions of `model`. */
export function adventureSearch(model: VaultModel, cards: ReadonlyMap<string, EntityCard>): AdventureSearch {
  const searchNames = nameSearch(cards.values())
  const sessions = sessionCards(model)
  const searchSessions = sessionSearch(sessions)
  return {
    searchNames,
    sessionCards: sessions,
    search: (query) => [...searchNames(query), ...searchSessions(query)],
  }
}
