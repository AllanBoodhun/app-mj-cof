import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { NOTE_OUTBOX_DATABASE, type NoteOutbox, type QueuedNote } from '../../ports'

/**
 * The outbox lives in its own database, `cof-mj-notes` (AD-9, C5): the purge of
 * older cache formats only looks at `cof-mj-v<N>`, and emptying the cache
 * never reaches it. Auto-incremented keys keep the order the notes were added.
 */
interface OutboxSchema extends DBSchema {
  outbox: { key: number; value: QueuedNote; indexes: { id: string } }
}

/** `NoteOutbox` over IndexedDB, in the database `cof-mj-notes`. */
export function createIndexedDbNoteOutbox(): NoteOutbox {
  let dbPromise: Promise<IDBPDatabase<OutboxSchema>> | null = null
  const db = () => {
    dbPromise ??= openDB<OutboxSchema>(NOTE_OUTBOX_DATABASE, 1, {
      upgrade(database) {
        const store = database.createObjectStore('outbox', { autoIncrement: true })
        store.createIndex('id', 'id')
      },
    })
    // The caller still gets the failure; the next call tries to open the database again.
    dbPromise.catch(() => {
      dbPromise = null
    })
    return dbPromise
  }

  return {
    async add(note) {
      const tx = (await db()).transaction('outbox', 'readwrite')
      // Checked and added in one transaction: a note given twice is kept once.
      if ((await tx.store.index('id').count(note.id)) === 0) await tx.store.add(note)
      await tx.done
    },
    list: async () => (await db()).getAll('outbox'),
    async remove(ids) {
      const tx = (await db()).transaction('outbox', 'readwrite')
      for (const id of ids) {
        for (const key of await tx.store.index('id').getAllKeys(id)) await tx.store.delete(key)
      }
      await tx.done
    },
    async persist() {
      const storage = globalThis.navigator?.storage
      if (typeof storage?.persist !== 'function') return 'unsupported'
      try {
        return (await storage.persist()) ? 'granted' : 'refused'
      } catch {
        return 'unsupported'
      }
    },
  }
}
