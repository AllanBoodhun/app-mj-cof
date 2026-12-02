import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { CachedFile, FileCache } from '../../ports'

/**
 * Format version of the cache (AD-8). Changing what `files` or `meta` hold
 * increments it: the database becomes `cof-mj-v<N>` and the cache stores of
 * older databases are purged. Any other store (the note outbox of epic 3) is
 * never touched by that purge.
 */
export const CACHE_FORMAT_VERSION = 1
const PREFIX = 'cof-mj-v'
export const DATABASE_NAME = `${PREFIX}${CACHE_FORMAT_VERSION}`

/** Stores that only hold a copy of Drive, and may therefore be purged. */
const CACHE_STORES = ['files', 'meta'] as const
const ROOT_ID_KEY = 'rootId'

interface CacheSchema extends DBSchema {
  files: { key: string; value: CachedFile }
  meta: { key: string; value: string }
}

/** Empties the cache stores of `cof-mj-v<k>` databases with k < N, keeping every other store. */
async function purgeOlderCaches(): Promise<void> {
  const databases = (await indexedDB.databases?.()) ?? []
  for (const { name } of databases) {
    const match = name ? new RegExp(`^${PREFIX}(\\d+)$`).exec(name) : null
    if (!name || !match || Number(match[1]) >= CACHE_FORMAT_VERSION) continue
    const old = await openDB(name)
    try {
      const stores = CACHE_STORES.filter((store) => old.objectStoreNames.contains(store))
      if (stores.length === 0) continue
      const tx = old.transaction(stores, 'readwrite')
      await Promise.all([...stores.map((store) => tx.objectStore(store).clear()), tx.done])
    } finally {
      old.close()
    }
  }
}

/** `FileCache` over IndexedDB, in the database `cof-mj-v1` (AD-8). */
export function createIndexedDbFileCache(): FileCache {
  let dbPromise: Promise<IDBPDatabase<CacheSchema>> | null = null
  const db = () => {
    dbPromise ??= (async () => {
      // A failed purge must not prevent reading the current cache.
      await purgeOlderCaches().catch(() => undefined)
      return openDB<CacheSchema>(DATABASE_NAME, 1, {
        upgrade(database) {
          if (!database.objectStoreNames.contains('files')) database.createObjectStore('files', { keyPath: 'id' })
          if (!database.objectStoreNames.contains('meta')) database.createObjectStore('meta')
        },
      })
    })()
    dbPromise.catch(() => {
      dbPromise = null
    })
    return dbPromise
  }

  return {
    list: async () => (await db()).getAll('files'),
    get: async (id) => (await db()).get('files', id),
    async put(file) {
      const { id, path, checksum, text } = file
      await (await db()).put('files', checksum === undefined ? { id, path, text } : { id, path, checksum, text })
    },
    delete: async (id) => (await db()).delete('files', id),
    clear: async () => (await db()).clear('files'),
    getRootId: async () => (await (await db()).get('meta', ROOT_ID_KEY)) ?? null,
    async setRootId(rootId) {
      await (await db()).put('meta', rootId, ROOT_ID_KEY)
    },
    getMeta: async (key) => (await (await db()).get('meta', `x:${key}`)) ?? null,
    async setMeta(key, value) {
      await (await db()).put('meta', value, `x:${key}`)
    },
  }
}
