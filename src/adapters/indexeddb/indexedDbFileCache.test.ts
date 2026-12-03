/// <reference lib="dom" />
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { openDB } from 'idb'
import { beforeEach, describe, expect, it } from 'vitest'
import { CACHE_DATABASE_NAME as DATABASE_NAME } from '../../ports'
import { createIndexedDbFileCache } from './indexedDbFileCache'

beforeEach(() => {
  // A fresh, empty IndexedDB for every test.
  globalThis.indexedDB = new IDBFactory() as unknown as globalThis.IDBFactory
})

const prep = { id: 'f1', path: 'Aventures/A/Séances/01 - a/Préparation.md', checksum: 'abc', text: '# P' }

describe('indexedDbFileCache', () => {
  it('uses the database cof-mj-v1', () => {
    expect(DATABASE_NAME).toBe('cof-mj-v1')
  })

  it('keeps raw text with its ID, path and checksum, across instances', async () => {
    await createIndexedDbFileCache().put(prep)
    const reopened = createIndexedDbFileCache()
    expect(await reopened.get('f1')).toEqual(prep)
    expect(await reopened.list()).toEqual([prep])
  })

  it('deletes, clears and remembers the root folder', async () => {
    const cache = createIndexedDbFileCache()
    await cache.put(prep)
    await cache.put({ id: 'f2', path: 'Grimoire/R.md', text: 'r' })
    await cache.delete('f1')
    expect((await cache.list()).map((f) => f.id)).toEqual(['f2'])
    expect(await cache.get('f2')).toEqual({ id: 'f2', path: 'Grimoire/R.md', text: 'r' })

    expect(await cache.getRootId()).toBeNull()
    await cache.setRootId('root-1')
    await cache.clear()
    expect(await cache.list()).toEqual([])
    expect(await cache.getRootId()).toBe('root-1')

    expect(await cache.getMeta('diagnostics')).toBeNull()
    await cache.setMeta('diagnostics', '[]')
    expect(await createIndexedDbFileCache().getMeta('diagnostics')).toBe('[]')
  })

  it('purges the cache of an older format but never its other stores (notes)', async () => {
    const old = await openDB('cof-mj-v0', 1, {
      upgrade(db) {
        db.createObjectStore('files', { keyPath: 'id' })
        db.createObjectStore('notes', { keyPath: 'id' })
      },
    })
    await old.put('files', { id: 'old', path: 'x.md', text: 'x' })
    await old.put('notes', { id: 'n1', texte: 'à envoyer' })
    old.close()

    await createIndexedDbFileCache().list()

    const after = await openDB('cof-mj-v0')
    expect(await after.getAll('files')).toEqual([])
    expect(await after.getAll('notes')).toEqual([{ id: 'n1', texte: 'à envoyer' }])
    after.close()
  })
})
