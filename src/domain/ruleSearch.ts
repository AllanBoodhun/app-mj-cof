// Rules of the grimoire (R11, R12, R19): their cards, their search by title or keyword,
// and the links that open them. Rebuilt from the model of each snapshot, never kept on the device (AD-8).
import MiniSearch from 'minisearch'
import { firstPlainLine, linkName } from './entities'
import { entityKey } from './names'
import type { Block } from './preparation'
import type { RuleSheet } from './vault'

/** What the panel shows of a rule: its title, its source and its text. */
export interface RuleCard {
  /** Starts with a NUL, which no file name nor link gives: never the key of an entity card. */
  key: string
  name: string
  /** The `source` property, when the sheet gives one. */
  source?: string
  blocks: Block[]
}

/** A rule the search found. */
export interface RuleHit {
  kind: 'rule'
  key: string
  name: string
  source?: string
  /** First line of text of the sheet; empty when it has none. */
  excerpt: string
  /** True when the whole query is the title or a keyword of the rule (entity keys). */
  exact: boolean
}

/** Start of the key of a rule card. */
export const RULE_CARD_PREFIX = '\u0000regle/'

/** At most this many rules in the results. */
export const MAX_RULE_HITS = 20

interface RuleDoc {
  id: string
  name: string
  keywords: string
}

/** Each word compares by its entity key: accents, case and Unicode form do not count. */
const processTerm = (term: string) => entityKey(term) || null

/** The rules of the model with their keywords, one per entity key (the first by path), by card key. */
function byCardKey(rules: readonly RuleSheet[]): Map<string, RuleSheet> {
  const byKey = new Map<string, RuleSheet>()
  for (const rule of rules) {
    const key = `${RULE_CARD_PREFIX}${rule.key}`
    if (!byKey.has(key)) byKey.set(key, rule)
  }
  return byKey
}

/** A card for each rule of the grimoire, by key. */
export function ruleCards(rules: readonly RuleSheet[]): Map<string, RuleCard> {
  return new Map(
    [...byCardKey(rules)].map(([key, { name, source, blocks }]) => [key, { key, name, ...(source ? { source } : {}), blocks }]),
  )
}

/**
 * Builds the rule search: a query matches the rules whose title or keywords hold a word
 * starting with each of its words (no fuzzy match, never the text of the rule). Order:
 * exact title, then exact keyword, then the others; by title (`fr`) at equal rank; at most
 * `MAX_RULE_HITS`. An empty or blank query finds nothing.
 */
export function ruleSearch(rules: readonly RuleSheet[]): (query: string) => RuleHit[] {
  const byKey = byCardKey(rules)
  const index = new MiniSearch<RuleDoc>({ fields: ['name', 'keywords'], processTerm })
  index.addAll([...byKey].map(([id, rule]) => ({ id, name: rule.name, keywords: rule.keywords.join(' ; ') })))
  return (query) => {
    if (!query.trim()) return []
    const asked = entityKey(query)
    return index
      .search(query, { prefix: true, combineWith: 'AND' })
      .flatMap((result) => {
        const rule = byKey.get(result.id as string)
        if (!rule) return []
        const rank = rule.key === asked ? 0 : rule.keywords.some((keyword) => entityKey(keyword) === asked) ? 1 : 2
        return [{ key: result.id as string, rule, rank }]
      })
      .sort((a, b) => a.rank - b.rank || a.rule.name.localeCompare(b.rule.name, 'fr') || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
      .slice(0, MAX_RULE_HITS)
      .map(({ key, rule: { name, source, blocks }, rank }) => ({
        kind: 'rule' as const,
        key,
        name,
        ...(source ? { source } : {}),
        excerpt: firstPlainLine(blocks),
        exact: rank < 2,
      }))
  }
}

/** Key of the rule card a `[[…]]` target names by its last segment (with or without `Grimoire/`), or null. */
export function ruleLink(cards: ReadonlyMap<string, RuleCard>, target: string): string | null {
  const name = linkName(target)
  if (!name || name.attachment) return null
  const key = `${RULE_CARD_PREFIX}${name.key}`
  return cards.has(key) ? key : null
}
