// Search of the notes taken in session (R7): their cards and their search by text or scene title.
// Rebuilt from the model of each snapshot, never kept on the device (AD-8).
import { syntheticKey } from './cardKeys'
import { MAX_HITS, matchIndex } from './matching'
import type { VaultModel } from './vault'

/** What the panel shows of a note of a session journal: its session, time, scene and full text. */
export interface NoteCard {
  /** A synthetic key (`syntheticKey`): never the key of an entity card. */
  key: string
  /** The integer `NN` of its session folder (AD-2). */
  number: number
  /** Title of its session. */
  title: string
  /** `HH:MM`, as written in the journal. */
  time: string
  /** Plain scene title, or `(hors scène)`. */
  scene: string
  text: string
  /** Marked `#regle-maison`. */
  houseRule?: boolean
}

/** A note the search found. */
export type NoteHit = NoteCard & { kind: 'note' }

/** Start of the key of a note card. */
export const NOTE_CARD_PREFIX = syntheticKey('note/')

/**
 * A card for each readable note of the sessions of the model, by key (the first when two share one),
 * most recent first: the highest session number first (in the order of the folders at equal number),
 * then the last line of its journal first. A line out of the format (`raw`) is never a card.
 */
export function noteCards(model: VaultModel): Map<string, NoteCard> {
  const found = new Map<string, { card: NoteCard; order: [number, number, number] }>()
  model.sessions.forEach((session, folderIndex) => {
    session.journal.forEach((line, lineIndex) => {
      if (line.kind !== 'note') return
      const { id, time, scene, text, houseRule } = line.note
      const key = `${NOTE_CARD_PREFIX}${session.folder}/${id}`
      if (found.has(key)) return
      const card = { key, number: session.number, title: session.title, time, scene, text, ...(houseRule ? { houseRule } : {}) }
      found.set(key, { card, order: [-session.number, folderIndex, -lineIndex] })
    })
  })
  const byRecency = [...found.values()].sort((a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1] || a.order[2] - b.order[2])
  return new Map(byRecency.map(({ card }) => [card.key, card]))
}

/**
 * Builds the note search: a query matches the notes whose text or scene title holds a word starting with
 * each of its words (never the house-rule mark nor the id). In the order of `cards` (most recent first),
 * at most `MAX_HITS`. An empty or blank query finds nothing.
 */
export function noteSearch(cards: ReadonlyMap<string, NoteCard>): (query: string) => NoteHit[] {
  const ordered = [...cards.values()]
  const rank = new Map(ordered.map((card, index) => [card.key, index]))
  const find = matchIndex(['text', 'scene'], ordered.map((card) => ({ id: card.key, text: card.text, scene: card.scene })))
  return (query) =>
    find(query)
      .map(({ id }) => id)
      .sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0))
      .slice(0, MAX_HITS)
      .flatMap((id) => {
        const card = cards.get(id)
        return card ? [{ kind: 'note' as const, ...card }] : []
      })
}
