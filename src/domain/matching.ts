// The search settings shared by every Ctrl+K index (names, rules): how a query matches,
// how results tie, and how many are kept. Built per snapshot, never kept on the device (AD-8).
import MiniSearch from 'minisearch'
import { entityKey } from './names'

/** At most this many results of each search: the list stays short enough to read at a glance. */
export const MAX_HITS = 20

/** Each word compares by its entity key: accents, case and Unicode form do not count. */
const processTerm = (term: string) => entityKey(term) || null

/** A document found, by id, with its MiniSearch score. */
export interface Match {
  id: string
  score: number
}

/**
 * An index over `docs` (by `fields`): a query matches the documents that hold, in these fields, a word
 * starting with each of its words (no fuzzy match). An empty or blank query finds nothing.
 */
export function matchIndex<T extends { id: string }>(fields: string[], docs: readonly T[]): (query: string) => Match[] {
  const index = new MiniSearch<T>({ fields, processTerm })
  index.addAll(docs)
  return (query) => {
    if (!query.trim()) return []
    return index.search(query, { prefix: true, combineWith: 'AND' }).map((result) => ({ id: result.id as string, score: result.score }))
  }
}

/** By name (`fr`), then by key: the same names always come in the same order. */
export function byNameThenKey(a: { name: string; key: string }, b: { name: string; key: string }): number {
  return a.name.localeCompare(b.name, 'fr') || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
}

/** `items` by `first`, then by name and key, at most `MAX_HITS`. */
export function bestFirst<T extends { name: string; key: string }>(items: T[], first: (a: T, b: T) => number): T[] {
  return items.sort((a, b) => first(a, b) || byNameThenKey(a, b)).slice(0, MAX_HITS)
}
