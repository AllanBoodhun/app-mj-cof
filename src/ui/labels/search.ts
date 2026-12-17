// Search (Ctrl+K) and its results: names, places, sessions, notes and rules.
import { sessionLabel, sessionNumberLabel, STATUS_SEPARATOR, TITLE_SEPARATOR } from './common'

// Search (Ctrl+K).

/** Accessible name of the search bar and of its field. */
export const SEARCH_LABEL = 'Chercher dans le grimoire'
/** The magnifier of the status line, on a device whose main pointer is a finger. */
export const SEARCH_OPEN_LABEL = 'Chercher'
export const SEARCH_PLACEHOLDER = 'Un nom : PJ, PNJ, lieu, faction…'
/** Shown when the search finds nothing (a name, a session, a note or a rule); the text typed stays (decided by Allan, 2026-12-17). */
export const NO_SEARCH_RESULT = 'Aucune trace dans le grimoire.'
/** Accessible name of the list of results. */
export const SEARCH_RESULTS_LABEL = 'Résultats de la recherche'
/** Origin of a name that has a sheet. */
export const SHEET_ORIGIN_LABEL = 'Fiche'
/** File of a session where a name is cited, after the session name. */
export const SESSION_FILE_LABELS = {
  report: 'compte-rendu',
  preparation: 'préparation',
} as const
/** Origin of a name cited by a session, e.g. « Séance 02 · La crypte — compte-rendu ». */
export const sessionOriginLabel = (number: number, title: string, file: keyof typeof SESSION_FILE_LABELS) =>
  `${sessionLabel(number, title)}${TITLE_SEPARATOR}${SESSION_FILE_LABELS[file]}`
/** Other sessions that cite the same name, e.g. « +2 séances ». */
export const otherSessionsLabel = (count: number) => (count === 1 ? '+1 séance' : `+${count} séances`)
/** Heading of the origin of a name on its card. */
export const APPEARS_IN_LABEL = 'Apparaît dans'

// Places (story 2.6).

/** Heading of the PNJ linked to a place, on its card. */
export const LINKED_NPCS_LABEL = 'PNJ liés'
/** Heading of the sessions where the group went to a place, on its card. */
export const PLACE_SESSIONS_LABEL = 'Séances'
/** Names the result line of a place or a session shows of a list before « +N ». */
const SUMMARY_NAMES = 3
/** The first names of a list, then « +N » for the others, e.g. « Zéphine, Ongmar, Lise +2 »; empty for no name. */
const namesSummary = (names: readonly string[]) => {
  const extra = names.length - SUMMARY_NAMES
  return names.length === 0 ? '' : `${names.slice(0, SUMMARY_NAMES).join(', ')}${extra > 0 ? ` +${extra}` : ''}`
}
/**
 * Result line of a place, e.g. « Zéphine Cordelâche, Henri-Thierry, Ongmar +2 · Séances 05, 03 »
 * (AD-10: `NN` on two digits); only the parts that are not empty, an empty text when both are.
 */
export const placeSummaryLabel = (npcs: readonly string[], sessions: readonly number[]) => {
  const names = namesSummary(npcs)
  const numbers = sessions.length === 0 ? '' : `${PLACE_SESSIONS_LABEL} ${sessions.map(sessionNumberLabel).join(', ')}`
  return [names, numbers].filter(Boolean).join(STATUS_SEPARATOR)
}

// Sessions (story 2.7).

/** Heading of the group of the sessions a search « séance N » finds, after « Aussi cités ». */
export const SESSION_GROUP_LABEL = 'Séances'
/**
 * Result line of a session, under its name: its PNJ, places and names cited, in the order given,
 * e.g. « Grimm Forgeval, Mère Ortie · Combe-Grise · Rat géant, Val-Morne, Plan +1 »; the empty lists left out.
 */
export const sessionSummaryLabel = (lists: readonly (readonly string[])[]) => lists.map(namesSummary).filter(Boolean).join(STATUS_SEPARATOR)

// Rules of the grimoire (story 2.9).

/** Heading of the group of the rules: first when a rule is the very text typed, else after « Séances ». */
export const RULE_GROUP_LABEL = 'Règles'
/** Source of a rule whose `source` is `maison`. */
export const HOUSE_RULE_LABEL = 'Règle maison'
/** Source of a rule whose sheet gives none. */
export const NO_RULE_SOURCE_LABEL = 'Source non indiquée'
/** Line under the title of a rule, in its result and on its card: « COF p. 220-222 », « Règle maison » or « Source non indiquée ». */
export const ruleSourceLabel = (source: string | undefined) => {
  if (!source?.trim()) return NO_RULE_SOURCE_LABEL
  return source.trim().toLocaleLowerCase('fr') === 'maison' ? HOUSE_RULE_LABEL : source.trim()
}

// Notes of the journals (story 3.7).

/** Heading of the group of the notes found, after « Séances » and before « Règles ». */
export const NOTE_GROUP_LABEL = 'Notes'
/** Time and scene of a note, e.g. « 21:58 · La salle du gardien ». */
export const noteMetaLabel = (time: string, scene: string) => `${time}${STATUS_SEPARATOR}${scene}`
/** Characters of a note its result line shows before « … ». */
const NOTE_EXCERPT_LENGTH = 80
/** Start of the text of a note on its result line: the first 80 characters, then « … » when there are more. */
export const noteExcerpt = (text: string) => {
  const chars = [...text]
  return chars.length <= NOTE_EXCERPT_LENGTH ? text : `${chars.slice(0, NOTE_EXCERPT_LENGTH).join('').trimEnd()}…`
}
