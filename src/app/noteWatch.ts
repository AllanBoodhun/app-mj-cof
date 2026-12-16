import { NOTE_STORAGE_ANSWER, type LocalState, type NoteOutbox, type StoragePersistence } from '../ports'

/**
 * What the outbox holds now and waits to read back: how many notes, and when the oldest entered
 * it (ms), null without note. `unreadable` when the outbox could not be read: nothing is known then.
 */
export interface PendingNotes {
  count: number
  oldestQueuedAt: number | null
  unreadable?: boolean
}

const ANSWERS: readonly string[] = ['granted', 'refused', 'unsupported'] satisfies StoragePersistence[]

/**
 * Watches the outbox for the status line (AD-9, C5): what waits in it, the notes
 * already read back in their journal, and the browser's answer to the request to
 * keep it, kept across a reload. The listeners hear each change the session app
 * reports (`notify`); they read the outbox again then.
 */
export function createNoteWatch(outbox: NoteOutbox, state: LocalState) {
  const listeners = new Set<() => void>()
  /** Notes read back in their journal and maybe still on the device (the 2 min guard): never counted. */
  let readBack = new Set<string>()
  const arrivals = new Map<string, Array<() => void>>()
  let storage: StoragePersistence | null = null
  let asked = false

  function notify() {
    for (const listener of [...listeners]) listener()
  }

  function kept(): StoragePersistence | null {
    try {
      const answer = state.get(NOTE_STORAGE_ANSWER)
      return answer !== null && ANSWERS.includes(answer) ? (answer as StoragePersistence) : null
    } catch {
      return null
    }
  }

  return {
    /** Count and age of the notes not yet read back; `unreadable` when the outbox cannot be read. */
    async pending(): Promise<PendingNotes> {
      const before = [...readBack]
      try {
        const notes = await outbox.list()
        const ids = new Set(notes.map((note) => note.id))
        // Only an ID known before the read and absent from it left the outbox.
        for (const id of before) if (!ids.has(id)) readBack.delete(id)
        const waiting = notes.filter((note) => !readBack.has(note.id))
        if (waiting.length === 0) return { count: 0, oldestQueuedAt: null }
        return { count: waiting.length, oldestQueuedAt: Math.min(...waiting.map((note) => note.queuedAt)) }
      } catch {
        return { count: 0, oldestQueuedAt: null, unreadable: true }
      }
    },

    /** These notes were read back in their journal (the sender's `onSaved`). */
    readBack(ids: readonly string[]) {
      readBack = new Set([...readBack, ...ids])
      for (const id of ids) {
        for (const resolve of arrivals.get(id) ?? []) resolve()
        arrivals.delete(id)
      }
    },

    /** Resolves once the note `id` is read back in its journal. */
    arrived(id: string): Promise<void> {
      if (readBack.has(id)) return Promise.resolve()
      return new Promise((resolve) => arrivals.set(id, [...(arrivals.get(id) ?? []), resolve]))
    },

    /** The browser's answer to this tab's request, else the one kept on the device; null without either. */
    storage: (): StoragePersistence | null => storage ?? kept(),

    /** Whether the answer of `storage` came to this tab, not from an earlier page. */
    answeredHere: () => storage !== null,

    /** Asks once that the outbox be kept (`navigator.storage.persist()`); a failure counts as `unsupported`. */
    askToKeep() {
      if (asked) return
      asked = true
      void outbox
        .persist()
        .catch((): StoragePersistence => 'unsupported')
        .then((answer) => {
          storage = answer
          try {
            state.set(NOTE_STORAGE_ANSWER, answer)
          } catch {
            // Nothing kept: the next page knows no answer.
          }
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
