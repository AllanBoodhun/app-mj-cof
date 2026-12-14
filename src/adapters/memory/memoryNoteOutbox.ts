import type { NoteOutbox, QueuedNote, StoragePersistence } from '../../ports'

/**
 * `NoteOutbox` kept in memory only: for tests, with the contract of the
 * IndexedDB one. Two apps given the same instance see the same notes, as a
 * reloaded page sees the notes of the page before.
 */
export function createMemoryNoteOutbox(initial: readonly QueuedNote[] = [], persisted: StoragePersistence = 'granted'): NoteOutbox {
  let notes = initial.map((note) => structuredClone(note))
  return {
    async add(note) {
      if (!notes.some((kept) => kept.id === note.id)) notes.push(structuredClone(note))
    },
    list: async () => notes.map((note) => structuredClone(note)),
    async remove(ids) {
      notes = notes.filter((note) => !ids.includes(note.id))
    },
    persist: async () => persisted,
  }
}
