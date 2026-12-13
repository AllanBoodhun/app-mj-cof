import { JOURNAL_FILE } from './glossary'
import { sameName } from './names'
import type { VaultDiagnostic } from './vault/model'

/** A child of a session folder, as the vault lists it. */
export interface JournalCandidate {
  id: string
  name: string
  isFolder: boolean
  /** Creation time (ISO 8601), when the source gives it. */
  created?: string
  /** True when the file carries the journal mark (Drive `appProperties.cofMj = "journal"`). */
  journalMark?: boolean
}

export interface JournalPick<T> {
  /** The journal the notes go to; absent when the folder has none. */
  journal?: T
  /** Other journals of the folder: never written (AD-3), only reported. */
  duplicates: T[]
}

/** Oldest first: by creation time, an entry without one after the dated ones, then by smaller ID. */
function byAge(a: JournalCandidate, b: JournalCandidate): number {
  if (a.created !== b.created) {
    if (a.created === undefined) return 1
    if (b.created === undefined) return -1
    return a.created < b.created ? -1 : 1
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/**
 * The journal of a session folder (AD-9, story 3.12): marked files, whatever
 * their name, win; without any, files named `Journal.md`. The oldest of them
 * is the journal, the others are duplicates. Once a file is marked, an unmarked
 * `Journal.md` beside it is a duplicate too.
 */
export function pickJournal<T extends JournalCandidate>(entries: readonly T[]): JournalPick<T> {
  const files = entries.filter((e) => !e.isFolder)
  const named = files.filter((e) => sameName(e.name, JOURNAL_FILE))
  const marked = files.filter((e) => e.journalMark)
  const [journal, ...others] = [...(marked.length > 0 ? marked : named)].sort(byAge)
  const unmarkedNamed = marked.length > 0 ? named.filter((e) => !e.journalMark) : []
  return { journal, duplicates: [...others, ...unmarkedNamed] }
}

/** The diagnostic of a session folder holding several journals, or null when it has at most one. */
export function journalDuplicates(folderPath: string, entries: readonly JournalCandidate[]): VaultDiagnostic | null {
  const { journal, duplicates } = pickJournal(entries)
  if (!journal || duplicates.length === 0) return null
  return { message: `Journaux en double : les notes vont dans « ${journal.name} »`, path: folderPath }
}
