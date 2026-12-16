import type { SheetMetaKey } from '../glossary'
import type { JournalLine } from '../journal'
import type { Block, Inline, Npc, Outline, Preparation, PreparationAnalysis, WikiLink } from '../preparation'

/** A vault file as the domain sees it: a path relative to the root and its raw text. */
export interface VaultFile {
  path: string
  text: string
  /** Drive file ID, when the source gives it: the journal choice breaks ties with it (AD-9). */
  id?: string
  /** Creation time (ISO 8601), when the source gives it: the oldest journal wins (AD-9). */
  created?: string
  /** True when the file carries the journal mark (AD-9, story 3.12). */
  journalMark?: boolean
}

export interface VaultDiagnostic {
  message: string
  /** File or folder the diagnostic is about, relative to the vault root. */
  path?: string
}

export interface VaultSession {
  /** The integer `NN` of the folder name (AD-2). */
  number: number
  title: string
  /** Name of the session folder, e.g. `02 - Le pont`. */
  folder: string
  hasPreparation: boolean
  hasReport: boolean
  /** Analysis of `Préparation.md`, when there is one. */
  preparation?: PreparationAnalysis
  outline?: Outline
  /** Links and `pnj` callouts of `Compte-rendu.md`, when there is one (AD-6 relations). */
  report?: SessionReport
  /**
   * Lines of the session's journal (AD-9), in the order of the file, without its properties nor
   * its blank lines; empty when the folder has no journal. The journal is the one the notes go to (`pickJournal`).
   */
  journal: JournalLine[]
}

/** What the relations of AD-6 need from a `Compte-rendu.md`: its links, its `pnj` callouts and its content. */
export interface SessionReport {
  links: WikiLink[]
  npcs: Npc[]
  /** The whole analysed report: where each name is cited, for the search (AD-6). */
  content: Preparation
}

/** Kind of a sheet of the adventure: character (by its `role`), place or faction. */
export type SheetKind = 'pc' | 'npc' | 'place' | 'faction'

/** A rule sheet of `Grimoire/` (AD-6: shared by every adventure): a `.md` file whose `type` is `regle`. */
export interface RuleSheet {
  /** Entity key of the file name (AD-6). */
  key: string
  /** File name without its extension, NFC. */
  name: string
  /** The `mots_cles` property: its texts, a single value as a list of one; blanks left out. */
  keywords: string[]
  /** The `source` property, trimmed, when it is a non-empty text. */
  source?: string
  /** Body of the sheet, without its properties nor its `#` title. */
  blocks: Block[]
  path: string
}

/** A sheet of `Personnages/`, `Lieux/` or `Factions/` of the open adventure (AD-2, AD-5). */
export interface EntitySheet {
  /** Entity key of the file name (AD-6). */
  key: string
  /** File name without its extension, NFC. */
  name: string
  kind: SheetKind
  /** The `resume` property, when it is a non-empty text. */
  summary?: string
  /** `statut`, `faction` and `lieu`, in that order, when they are not blank; their links kept. */
  meta: SheetMeta[]
  /** Body of the sheet, without its properties nor its `#` title. */
  blocks: Block[]
  path: string
}

/** A property of a sheet shown under its summary. */
export interface SheetMeta {
  key: SheetMetaKey
  value: Inline[]
}

/** What the adventure home recalls of `Aventure.md` (R16): its two `##` sections, empty when missing. */
export interface AdventureRecap {
  lastEvent: Block[]
  threads: Block[]
}

/** The single vault model (AD-6), rebuilt from raw texts at every load. */
export interface VaultModel {
  /** Name of the open adventure, or null when the vault has none. */
  adventure: string | null
  /** Sessions of the open adventure, from the lowest `NN` to the highest. */
  sessions: VaultSession[]
  /** Sheets of the open adventure, by path. */
  sheets: EntitySheet[]
  /** Entity keys of the rules of `Grimoire/` (a link to a rule is not an entity). */
  ruleKeys: string[]
  /** Rule sheets of `Grimoire/` (`type: regle`), by path. */
  rules: RuleSheet[]
  /** Sections of `Aventure.md` of the open adventure; both empty without the file. Absent without an adventure. */
  recap?: AdventureRecap
  diagnostics: VaultDiagnostic[]
}

export interface AdventureCandidate {
  name: string
  /** True when the folder holds an `Aventure.md` (AD-2). */
  hasAdventureFile: boolean
}

export interface AdventureChoice {
  adventure: string | null
  /** The eligible adventures, by alphabetical order (story 3.10). */
  adventures: string[]
  /** The adventure wanted but not found, replaced by the first one; null otherwise. */
  missing: string | null
  diagnostics: VaultDiagnostic[]
}
