// Search by session number (R9): « séance 5 » finds the sessions of that `NN` and
// what they hold. Built from the model of each snapshot, never kept on the device (AD-8).
import { syntheticKey } from './cardKeys'
import { sessionEntities, type EntityGroup } from './entities'
import { entityKey } from './names'
import type { VaultModel } from './vault'

/** What the panel shows of a session opened from the search: its PNJ, places, factions and names, without the PJ. */
export interface SessionCard {
  /** A synthetic key (`syntheticKey`): never the key of an entity card. */
  key: string
  /** The integer `NN` of the folder name (AD-2). */
  number: number
  title: string
  /** The groups of its panel but the PJ (preparation and report together), same order; no empty group. */
  groups: EntityGroup[]
}

/** A session the search found. */
export type SessionHit = SessionCard & { kind: 'session' }

/** Start of the key of a session card. */
export const SESSION_CARD_PREFIX = syntheticKey('session/')

/**
 * The number a query asks for: the whole query is `séance` (accents and case ignored),
 * spaces or not, then digits (leading zeros ignored). Null for any other query.
 */
export function sessionQueryNumber(query: string): number | null {
  const match = /^seance ?(\d+)$/.exec(entityKey(query))
  return match ? Number.parseInt(match[1], 10) : null
}

/** A card for each session of the model, preparation or not, in the order of the folders, by key. */
export function sessionCards(model: VaultModel): Map<string, SessionCard> {
  const cards = new Map<string, SessionCard>()
  for (const session of model.sessions) {
    const key = `${SESSION_CARD_PREFIX}${session.folder}`
    if (cards.has(key)) continue
    const groups = sessionEntities(model, session).groups.filter((group) => group.kind !== 'pc' && group.entities.length > 0)
    cards.set(key, { key, number: session.number, title: session.title, groups })
  }
  return cards
}

/** Every session whose number a query asks for (`sessionQueryNumber`), in the order of the folders. */
export function sessionSearch(cards: ReadonlyMap<string, SessionCard>): (query: string) => SessionHit[] {
  return (query) => {
    const number = sessionQueryNumber(query)
    if (number === null) return []
    return [...cards.values()].filter((card) => card.number === number).map((card) => ({ kind: 'session' as const, ...card }))
  }
}
