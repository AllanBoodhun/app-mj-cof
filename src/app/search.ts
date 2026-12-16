import { ENTITY_KINDS, type EntityCard } from '../domain/entities'
import { noteCards, noteSearch, type NoteCard, type NoteHit } from '../domain/noteSearch'
import { ruleCards, ruleLink, ruleSearch, type RuleCard, type RuleHit } from '../domain/ruleSearch'
import { nameSearch, type NameHit } from '../domain/search'
import { sessionCards, sessionSearch, type SessionCard, type SessionHit } from '../domain/sessionSearch'
import type { VaultModel } from '../domain/vault'

/** A card the panel opens, with its kind: an entity, a session, a rule or a note of a journal. */
export type CardOf =
  | { kind: 'entity'; card: EntityCard }
  | { kind: 'session'; card: SessionCard }
  | { kind: 'rule'; card: RuleCard }
  | { kind: 'note'; card: NoteCard }

/** A result of the Ctrl+K search: a name, a session asked by its number, a note of a journal, or a rule of the grimoire. */
export type SearchHit = NameHit | SessionHit | NoteHit | RuleHit

/** The searches of a snapshot. Rebuilt with each snapshot, never kept on the device (AD-8). */
export interface AdventureSearch {
  /**
   * Cards whose name holds a word starting with each word of `query`, best first (at most 20), with their origin.
   * The index follows `cards`.
   */
  searchNames: (query: string) => NameHit[]
  /** A card for each session of the adventure, by key: its PNJ, places, factions and names, without the PJ. */
  sessionCards: ReadonlyMap<string, SessionCard>
  /** A card for each rule of the grimoire, by key: its title, its source and its text. */
  ruleCards: ReadonlyMap<string, RuleCard>
  /** A card for each readable note of the journals of the adventure, by key, most recent first. */
  noteCards: ReadonlyMap<string, NoteCard>
  /** The card of `key` with its kind (an entity of `cards`, a session, a rule or a note), or undefined when none has it. */
  cardOf: (key: string) => CardOf | undefined
  /**
   * Every result, in display order, each kind in one run: the names `searchNames` finds by entity kind
   * (`ENTITY_KINDS` order, best first within a kind), then the sessions a query « séance N » asks for,
   * in the order of the folders, then the notes found by their text or scene (most recent first, at most 20),
   * then the rules found; the rules first when one is the whole title or keyword of the query (exact ones first among them).
   */
  search: (query: string) => SearchHit[]
  /**
   * Key of the card a `[[…]]` target opens, or null when the link names none (AD-1: the UI calls the domain through here):
   * the entity card `resolveEntity` gives, else the rule its last segment names.
   */
  resolveLink: (target: string) => string | null
}

/** The searches over the entity `cards`, the sessions, the notes and the rules of `model`; `resolveEntity` resolves a link to an entity card. */
export function adventureSearch(
  model: VaultModel,
  cards: ReadonlyMap<string, EntityCard>,
  resolveEntity: (target: string) => string | null = () => null,
): AdventureSearch {
  const searchNames = nameSearch(cards.values())
  const sessions = sessionCards(model)
  const searchSessions = sessionSearch(sessions)
  const rules = ruleCards(model.rules)
  const searchRules = ruleSearch(model.rules)
  const notes = noteCards(model)
  const searchNotes = noteSearch(notes)
  return {
    searchNames,
    sessionCards: sessions,
    ruleCards: rules,
    noteCards: notes,
    cardOf: (key) => {
      const entity = cards.get(key)
      if (entity) return { kind: 'entity', card: entity }
      const session = sessions.get(key)
      if (session) return { kind: 'session', card: session }
      const rule = rules.get(key)
      if (rule) return { kind: 'rule', card: rule }
      const note = notes.get(key)
      return note && { kind: 'note', card: note }
    },
    search: (query) => {
      const found = searchRules(query)
      const names = searchNames(query)
      const byKind = ENTITY_KINDS.flatMap((kind) => names.filter((hit) => hit.kind === kind))
      const rest: SearchHit[] = [...byKind, ...searchSessions(query), ...searchNotes(query)]
      return found[0]?.exact ? [...found, ...rest] : [...rest, ...found]
    },
    resolveLink: (target) => resolveEntity(target) ?? ruleLink(rules, target),
  }
}
