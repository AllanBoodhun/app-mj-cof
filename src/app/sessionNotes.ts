import { createNoteSender } from './noteSender'
import { createNoteWatch } from './noteWatch'
import type { FrozenNote, NoteResult, SentNote } from './notes'
import type { SessionAppDeps } from './sessionDeps'

/** What `addNote` gives: the note is kept on the device and `result` says how its first send went, or it is not kept. */
export type NoteAdded = { status: 'queued'; result: Promise<SentNote> } | Extract<NoteResult, { status: 'failed' }>

export interface SessionNotesDeps extends Pick<SessionAppDeps, 'outbox' | 'vault' | 'writer' | 'cache' | 'state'> {
  /** True when this tab leads the session and has a writer (AD-10). */
  leads: () => boolean
  isOnline: () => boolean
}

/**
 * Use cases of the outbox of the notes (AD-9): its watch, its one sender and the note added.
 * `send` sends the outbox now, for the other use cases of the session (AD-9: at each refresh).
 */
export function createSessionNotes({ outbox, vault, writer, cache, state, leads, isOnline }: SessionNotesDeps) {
  const canSend = () => (!leads() ? 'forbidden' : isOnline() ? true : 'offline') as true | 'offline' | 'forbidden'
  const watch = createNoteWatch(outbox, state)
  const sender = createNoteSender({ outbox, vault, writer, cache, state, canSend, onPass: watch.notify, onSaved: watch.readBack })
  const send = () => sender.send()

  return {
    send,

    /**
     * The outbox seen by the status line and the notes bar: waiting notes, the answer to keep
     * it (and whether it came to this tab), its changes, and when a note is read back.
     */
    notes: {
      pending: watch.pending,
      storage: watch.storage,
      answeredHere: watch.answeredHere,
      subscribe: watch.subscribe,
      arrived: watch.arrived,
    },

    /** Sends the outbox now, e.g. when the network returns. Never rejects. */
    sendNotes: send,

    /**
     * Keeps a note frozen by `freezeNote` in the outbox, before any call to
     * Drive, then sends the outbox (AD-9, C5). The note goes to the journal of
     * the session frozen with it; `result` says how the first send that
     * handled it went. Only the leading tab notes (AD-10): any other role is
     * refused, nothing kept. Never rejects: a note the device cannot keep is
     * `failed` (`storage`), and its caller keeps it.
     */
    async addNote(note: FrozenNote): Promise<NoteAdded> {
      if (!leads()) return { status: 'failed', kind: 'forbidden' }
      // Asked once, at the first note, never at start-up (AD-9).
      watch.askToKeep()
      try {
        await outbox.add({ ...note, queuedAt: Date.now() })
      } catch (error) {
        // The status line reads the outbox again: if it reads, the bar alone tells the failure.
        watch.notify()
        return { status: 'failed', kind: 'storage', detail: String(error) }
      }
      const result = sender.result(note.id)
      void sender.send()
      watch.notify()
      return { status: 'queued', result }
    },
  }
}
