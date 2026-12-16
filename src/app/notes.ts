import { JOURNAL_FILE } from '../domain/glossary'
import { appendLines, cleanNoteText, cleanSceneTitle, hasNote, type JournalNote } from '../domain/journal'
import { pickJournal } from '../domain/journalFile'
import type { SceneRef } from '../domain/scenes'
import type { VaultErrorKind, VaultReader, VaultWriter } from '../ports'
import { toErrorState, type ErrorState } from './errorState'
import { noteFolder } from './noteFolder'

/** The session a note goes to, as `VaultSnapshot.preparation` gives it. */
export interface NoteSession {
  adventure: string
  sessionNumber: number
  /** Name of the session folder, e.g. `02 - La crypte`. */
  sessionFolder: string
  /** Drive ID of the session folder, when the last sync gave it (AD-9). */
  sessionFolderId?: string
}

/** A note fixed when taken, with the session it goes to (AD-9); its line is that of `JournalNote`. */
export interface FrozenNote extends JournalNote {
  session: NoteSession
}

/** Why a note is not saved: a vault failure, or `storage` when the device could not keep or read it. */
export type NoteFailureKind = VaultErrorKind | 'storage'

/** Where a queued note stands after a send: read back in its journal, or still waiting, with why. */
export type SentNote = { status: 'saved' } | { status: 'pending'; kind: NoteFailureKind }

export type NoteResult = SentNote | { status: 'failed'; kind: NoteFailureKind; detail?: string }

/** What one write of a session's notes gave: the IDs read back, the others with the failure that kept them. */
export interface NotesSent {
  saved: string[]
  missing: string[]
  /** Set whenever `missing` is not empty. */
  error?: ErrorState
}

export interface NoteDeps {
  vault: VaultReader
  writer: VaultWriter
  /** Folder ID of the vault root the session was read from. */
  rootId: string
}

const ID_LENGTH = 6

/** `n` then six random base-36 characters, e.g. `nk3f9a1` (Design Notes). */
function newNoteId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(ID_LENGTH))
  return `n${Array.from(bytes, (b) => (b % 36).toString(36)).join('')}`
}

const twoDigits = (n: number) => String(n).padStart(2, '0')

interface FreezeInput {
  session: NoteSession
  scene: SceneRef | null
  text: string
  now: Date
  /** Marked `#regle-maison`: the mark is fixed with the note. */
  houseRule?: boolean
}

/**
 * A note as Allan validates it (AD-9): ID, session open on screen (with its
 * folder ID when known), local time
 * `HH:MM`, plain title of the scene being played (or `(hors scène)`),
 * one-line text and the `#regle-maison` mark when asked, all fixed now and
 * never computed again when the note is sent or sent again.
 */
export function freezeNote({ session, scene, text, now, houseRule }: FreezeInput): FrozenNote {
  const fixed: NoteSession = { adventure: session.adventure, sessionNumber: session.sessionNumber, sessionFolder: session.sessionFolder }
  if (session.sessionFolderId) fixed.sessionFolderId = session.sessionFolderId
  const note: FrozenNote = {
    id: newNoteId(),
    session: fixed,
    time: `${twoDigits(now.getHours())}:${twoDigits(now.getMinutes())}`,
    scene: cleanSceneTitle(scene?.key.title),
    text: cleanNoteText(text),
  }
  if (houseRule) note.houseRule = true
  return note
}

/**
 * Adds frozen notes, all of the same session, at the end of the journal of
 * that session, never the one open when they are sent (AD-9), in one write
 * and in their order: in the folder of the ID fixed with them, else of their
 * names (`noteFolder`). The journal is the one `pickJournal` chooses (the
 * marked file, whatever its name); the session folder without one gets a
 * `Journal.md` carrying the mark. The journal is read just before the write,
 * so that a note sent again is never added twice, then read again: a note is
 * saved only once its ID is read back. An unmarked journal then gets the
 * mark; a failure there leaves the notes saved. Only the journal is ever
 * created, written or marked; never a folder, never a duplicate. `signal`
 * aborts the Drive requests; once aborted, nothing more is written. Never rejects.
 */
export async function addNotes(
  { vault, writer, rootId }: NoteDeps,
  notes: readonly FrozenNote[],
  signal?: AbortSignal,
): Promise<NotesSent> {
  const ids = notes.map((note) => note.id)
  if (notes.length === 0) return { saved: [], missing: [] }
  const { session } = notes[0]
  const options = { signal }
  try {
    const { folderId, entries } = await noteFolder(vault, rootId, session, options)
    const { journal } = pickJournal(entries)
    let fileId: string
    if (journal) {
      fileId = journal.id
      const text = await vault.readText(fileId, options)
      const next = appendLines(text, notes, session.sessionNumber)
      signal?.throwIfAborted()
      if (next !== text) await writer.writeText(fileId, next, options)
    } else {
      signal?.throwIfAborted()
      const text = appendLines('', notes, session.sessionNumber)
      fileId = (await writer.createText(folderId, JOURNAL_FILE, text, { journalMark: true, signal })).id
    }
    const written = await vault.readText(fileId, options)
    const saved = ids.filter((id) => hasNote(written, id))
    const missing = ids.filter((id) => !saved.includes(id))
    // The notes are read back, so they are saved whatever happens to the mark (metadata
    // only): not awaited, so a mark that fails or hangs never delays nor fails them.
    if (saved.length > 0 && journal && !journal.journalMark) void writer.markJournal(fileId).catch(() => undefined)
    if (missing.length === 0) return { saved, missing }
    return { saved, missing, error: { kind: 'not-found', detail: missing.map((id) => `^${id}`).join(' ') } }
  } catch (error) {
    return { saved: [], missing: ids, error: toErrorState(error, 'offline') }
  }
}
