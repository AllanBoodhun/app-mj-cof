import type { JournalNote } from '../domain/journal'

/** The session a queued note goes to, fixed when it was taken (AD-9). */
export interface OutboxSession {
  adventure: string
  sessionNumber: number
  /** Name of the session folder, e.g. `02 - La crypte`. */
  sessionFolder: string
  /** Drive ID of the session folder, fixed when taken (AD-9); absent for notes of older versions. */
  sessionFolderId?: string
}

/**
 * A note waiting on the device (AD-9, C5): every field fixed when Allan took
 * it, never computed again; `queuedAt` is when it entered the outbox (ms).
 */
export interface QueuedNote extends JournalNote {
  session: OutboxSession
  queuedAt: number
}

/** The browser's answer to the request to keep the outbox (AD-9). */
export type StoragePersistence = 'granted' | 'refused' | 'unsupported'

/**
 * Notes taken but not yet read back in their journal (AD-9, C5). Kept apart
 * from the vault cache: emptying or purging that cache never touches it.
 * Failures are thrown as plain errors.
 */
export interface NoteOutbox {
  /** Keeps a note; a note whose ID is already there is kept once. */
  add(note: QueuedNote): Promise<void>
  /** Every waiting note, in the order they were added. */
  list(): Promise<QueuedNote[]>
  /** Forgets the notes of these IDs; an unknown ID is ignored. */
  remove(ids: readonly string[]): Promise<void>
  /**
   * Asks the browser not to evict this storage: `granted`, `refused` when the
   * browser says no, `unsupported` without the API or when asking fails.
   */
  persist(): Promise<StoragePersistence>
}
