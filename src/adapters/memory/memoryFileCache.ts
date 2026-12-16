import { cachedFileOf, type CachedFile, type FileCache } from '../../ports'

/** `FileCache` kept in memory only: for tests, and the same contract as the IndexedDB one. */
export function createMemoryFileCache(initial: readonly CachedFile[] = [], rootId: string | null = null): FileCache {
  const files = new Map(initial.map((file) => [file.id, { ...file }]))
  let root = rootId
  const meta = new Map<string, string>()
  return {
    list: async () => [...files.values()].map((file) => ({ ...file })),
    get: async (id) => {
      const file = files.get(id)
      return file && { ...file }
    },
    put: async (file) => void files.set(file.id, cachedFileOf(file)),
    delete: async (id) => void files.delete(id),
    clear: async () => files.clear(),
    getRootId: async () => root,
    setRootId: async (id) => {
      root = id
    },
    getMeta: async (key) => meta.get(key) ?? null,
    setMeta: async (key, value) => void meta.set(key, value),
  }
}
