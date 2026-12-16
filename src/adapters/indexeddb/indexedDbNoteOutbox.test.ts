/// <reference lib="dom" />
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { openDB } from 'idb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { QueuedNote } from '../../ports'
import { createIndexedDbFileCache } from './indexedDbFileCache'
import { createIndexedDbNoteOutbox } from './indexedDbNoteOutbox'

beforeEach(() => {
  // A fresh, empty IndexedDB for every test.
  globalThis.indexedDB = new IDBFactory() as unknown as globalThis.IDBFactory
})
afterEach(() => vi.unstubAllGlobals())

const SESSION = { adventure: "La Crypte d'Essai", sessionNumber: 2, sessionFolder: '02 - La crypte' }
const note = (id: string, text = id): QueuedNote => ({ id, session: SESSION, time: '21:04', scene: '(hors scène)', text, queuedAt: 1 })

describe('indexedDbNoteOutbox', () => {
  it('lists the notes in the order they were added, each once, whatever their IDs', async () => {
    const outbox = createIndexedDbNoteOutbox()
    for (const id of ['nzzz', 'naaa', 'nmmm']) await outbox.add(note(id))
    await outbox.add(note('naaa', 'encore'))
    expect((await outbox.list()).map((n) => n.id)).toEqual(['nzzz', 'naaa', 'nmmm'])
    expect((await outbox.list())[1]).toEqual(note('naaa'))
  })

  it('removes by ID, ignoring an unknown one', async () => {
    const outbox = createIndexedDbNoteOutbox()
    for (const id of ['n1', 'n2', 'n3']) await outbox.add(note(id))
    await outbox.remove(['n1', 'n3', 'nx'])
    expect((await outbox.list()).map((n) => n.id)).toEqual(['n2'])
    await outbox.add(note('n4'))
    expect((await outbox.list()).map((n) => n.id)).toEqual(['n2', 'n4'])
  })

  it('keeps the notes across a reopening, as after a reload', async () => {
    await createIndexedDbNoteOutbox().add(note('n1'))
    await createIndexedDbNoteOutbox().add(note('n2'))
    expect((await createIndexedDbNoteOutbox().list()).map((n) => n.id)).toEqual(['n1', 'n2'])
  })

  it('is never touched by the cache: neither its clear nor the purge of older formats', async () => {
    const outbox = createIndexedDbNoteOutbox()
    await outbox.add(note('n1'))
    const old = await openDB('cof-mj-v0', 1, { upgrade: (db) => void db.createObjectStore('files', { keyPath: 'id' }) })
    old.close()
    const cache = createIndexedDbFileCache()
    await cache.put({ id: 'f', path: 'x.md', text: 'x' })
    await cache.clear()
    expect((await createIndexedDbNoteOutbox().list()).map((n) => n.id)).toEqual(['n1'])
    expect((await indexedDB.databases()).map((d) => d.name).sort()).toEqual(['cof-mj-notes', 'cof-mj-v0', 'cof-mj-v2'])
  })

  it('asks the browser to keep its storage: granted, refused, or unsupported without the API or when asking fails', async () => {
    const persist = vi.fn(async () => true)
    vi.stubGlobal('navigator', { storage: { persist } })
    expect(await createIndexedDbNoteOutbox().persist()).toBe('granted')
    expect(persist).toHaveBeenCalledTimes(1)
    vi.stubGlobal('navigator', { storage: { persist: async () => false } })
    expect(await createIndexedDbNoteOutbox().persist()).toBe('refused')
    vi.stubGlobal('navigator', { storage: { persist: async () => Promise.reject(new Error('refus')) } })
    expect(await createIndexedDbNoteOutbox().persist()).toBe('unsupported')
    vi.stubGlobal('navigator', {})
    expect(await createIndexedDbNoteOutbox().persist()).toBe('unsupported')
  })
})
