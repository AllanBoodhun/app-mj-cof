import type { NoteOutbox, StoragePersistence } from '../ports'

/** What the outbox holds now: how many notes, and when the oldest entered it (ms), null without note. */
export interface PendingNotes {
  count: number
  oldestQueuedAt: number | null
}

const NONE: PendingNotes = { count: 0, oldestQueuedAt: null }

/**
 * Watches the outbox for the status line (AD-9, C5): what waits in it, and the
 * browser's answer to the request to keep it. The listeners hear each change
 * the session app reports (`notify`); they read the outbox again then.
 */
export function createNoteWatch(outbox: NoteOutbox) {
  const listeners = new Set<() => void>()
  let storage: StoragePersistence | null = null
  let asked = false

  function notify() {
    for (const listener of [...listeners]) listener()
  }

  return {
    /** Count and age of the waiting notes; none when the outbox cannot be read. */
    async pending(): Promise<PendingNotes> {
      try {
        const notes = await outbox.list()
        if (notes.length === 0) return NONE
        return { count: notes.length, oldestQueuedAt: Math.min(...notes.map((note) => note.queuedAt)) }
      } catch {
        return NONE
      }
    },

    /** The browser's answer to the request to keep the outbox; null before it was asked and answered. */
    storage: () => storage,

    /** Asks once that the outbox be kept (`navigator.storage.persist()`); a failure counts as `unsupported`. */
    askToKeep() {
      if (asked) return
      asked = true
      void outbox
        .persist()
        .catch((): StoragePersistence => 'unsupported')
        .then((answer) => {
          storage = answer
          notify()
        })
    },

    /** `listener` hears each change of the outbox or of the answer; returns the unsubscribe. */
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },

    notify,
  }
}

export type NoteWatch = ReturnType<typeof createNoteWatch>
