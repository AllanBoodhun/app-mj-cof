import { ADVENTURES_DIR, JOURNAL_FILE, SESSIONS_DIR } from '../domain/glossary'
import { appendLine, cleanNoteText, cleanSceneTitle, hasNote, type JournalNote } from '../domain/journal'
import { pickJournal } from '../domain/journalFile'
import { sameName } from '../domain/names'
import type { SceneRef } from '../domain/scenes'
import { VaultError, type VaultReader, type VaultWriter } from '../ports'
import { toErrorState, type ErrorState } from './errorState'

/** The session a note goes to, as `VaultSnapshot.preparation` gives it. */
export interface NoteSession {
  adventure: string
  sessionNumber: number
  /** Name of the session folder, e.g. `02 - La crypte`. */
  sessionFolder: string
}

/** A note fixed when taken, with the session it goes to (AD-9); its line is that of `JournalNote`. */
export interface FrozenNote extends JournalNote {
  session: NoteSession
}

export type NoteResult = { status: 'saved' } | ({ status: 'failed' } & ErrorState)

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
}

/**
 * A note as Allan validates it (AD-9): ID, session open on screen, local time
 * `HH:MM`, plain title of the scene being played (or `(hors scène)`) and
 * one-line text, all fixed now and never computed again when the note is sent
 * or sent again.
 */
export function freezeNote({ session, scene, text, now }: FreezeInput): FrozenNote {
  return {
    id: newNoteId(),
    session: { adventure: session.adventure, sessionNumber: session.sessionNumber, sessionFolder: session.sessionFolder },
    time: `${twoDigits(now.getHours())}:${twoDigits(now.getMinutes())}`,
    scene: cleanSceneTitle(scene?.key.title),
    text: cleanNoteText(text),
  }
}

/** ID of the folder named `name` inside `folderId`; `not-found` when there is none. */
async function childFolder(vault: VaultReader, folderId: string, name: string): Promise<string> {
  const entry = (await vault.listChildren(folderId)).find((e) => e.isFolder && sameName(e.name, name))
  if (!entry) throw new VaultError('not-found', name)
  return entry.id
}

/**
 * Adds a frozen note at the end of the journal of its own session, never
 * that open when it is sent (AD-9). The journal is the one `pickJournal`
 * chooses (the marked file, whatever its name); the session folder without
 * one gets a `Journal.md` carrying the mark. The journal is read just before
 * the write, so that a note sent again is never added twice, then read again:
 * the note is saved only once its ID is read back. An unmarked journal then
 * gets the mark; a failure there leaves the note saved, and the next note
 * tries again. Only the journal is ever created, written or marked; never a
 * folder, never a duplicate.
 */
export async function addNote({ vault, writer, rootId }: NoteDeps, note: FrozenNote): Promise<NoteResult> {
  const { session } = note
  try {
    let folderId = rootId
    for (const name of [ADVENTURES_DIR, session.adventure, SESSIONS_DIR, session.sessionFolder]) {
      folderId = await childFolder(vault, folderId, name)
    }
    const { journal } = pickJournal(await vault.listChildren(folderId))
    let fileId: string
    if (journal) {
      fileId = journal.id
      const text = await vault.readText(fileId)
      const next = appendLine(text, note, session.sessionNumber)
      if (next !== text) await writer.writeText(fileId, next)
    } else {
      const text = appendLine('', note, session.sessionNumber)
      fileId = (await writer.createText(folderId, JOURNAL_FILE, text, { journalMark: true })).id
    }
    if (!hasNote(await vault.readText(fileId), note.id)) throw new VaultError('not-found', `^${note.id}`)
    // The note is read back, so it is saved whatever happens to the mark (metadata
    // only): not awaited, so a mark that fails or hangs never delays nor fails the note.
    if (journal && !journal.journalMark) void writer.markJournal(fileId).catch(() => undefined)
    return { status: 'saved' }
  } catch (error) {
    return { status: 'failed', ...toErrorState(error, 'offline') }
  }
}
