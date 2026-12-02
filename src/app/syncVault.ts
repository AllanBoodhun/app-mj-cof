import type { VaultDiagnostic } from '../domain/vault'
import {
  isVaultError,
  type CachedFile,
  type FileCache,
  type VaultErrorKind,
  type VaultReader,
} from '../ports'
import { listScope, type ScopeFile } from './listScope'

export interface SyncDeps {
  reader: VaultReader
  cache: FileCache
}

export type SyncResult =
  | { status: 'ok'; read: number; removed: number; diagnostics: VaultDiagnostic[] }
  | { status: 'error'; kind: VaultErrorKind; detail?: string }

/** Drive calls (listings and reads) in flight at the same time, to stay well under Drive's rate limits. */
const CONCURRENCY = 4
/** Per-file failures after which the last valid version is kept (AD-6). */
const UNREADABLE: ReadonlySet<VaultErrorKind> = new Set(['not-found', 'forbidden'])
/** `FileCache` meta key holding the last successful sync's diagnostics, as JSON. */
export const SYNC_DIAGNOSTICS_KEY = 'sync-diagnostics'
/**
 * `FileCache` meta key holding the IDs of the folders the last successful sync
 * listed (root, `Aventures/`, every adventure folder, every folder walked), as
 * JSON: a Drive change inside one of them may alter the scope.
 */
export const SCOPE_FOLDERS_KEY = 'scope-folders'

/** Wraps a reader so that at most `limit` of its calls run at once. */
function limitReader(reader: VaultReader, limit: number): VaultReader {
  let active = 0
  const waiting: Array<() => void> = []
  const run = async <T>(call: () => Promise<T>): Promise<T> => {
    if (active >= limit) await new Promise<void>((resolve) => waiting.push(resolve))
    active += 1
    try {
      return await call()
    } finally {
      active -= 1
      waiting.shift()?.()
    }
  }
  return {
    listChildren: (id) => run(() => reader.listChildren(id)),
    readText: (id) => run(() => reader.readText(id)),
  }
}

/**
 * Reads one listed file and returns the entry to cache, keeping the last valid
 * version when it is unreadable or empty (null: nothing to write).
 */
async function refresh(
  reader: VaultReader,
  file: ScopeFile,
  cached: CachedFile | undefined,
  diagnostics: VaultDiagnostic[],
): Promise<CachedFile | null> {
  let text: string
  try {
    text = await reader.readText(file.id)
  } catch (error) {
    if (!isVaultError(error) || !UNREADABLE.has(error.kind)) throw error
    diagnostics.push({
      message: cached ? 'Fichier illisible : sa dernière version est conservée' : 'Fichier illisible',
      path: file.path,
    })
    return cached && cached.path !== file.path ? { ...cached, path: file.path } : null
  }
  if (!text.trim()) {
    if (cached?.text.trim()) {
      // The old checksum stays, so the file is read again at the next sync.
      diagnostics.push({ message: 'Fichier vide dans Drive : sa dernière version est conservée', path: file.path })
      return { ...cached, path: file.path }
    }
    diagnostics.push({ message: 'Fichier vide dans Drive', path: file.path })
  }
  const entry: CachedFile = { id: file.id, path: file.path, text }
  if (file.checksum !== undefined) entry.checksum = file.checksum
  return entry
}

/**
 * Brings the cache in line with the vault (AD-8): lists the scope, reads only
 * files whose checksum or path changed, and removes files no longer listed.
 * Every listing and read happens first; the cache is only written once all of
 * them succeeded, so a failed sync leaves it (and its root) exactly as it was.
 */
export async function syncVault({ reader, cache }: SyncDeps, rootId: string): Promise<SyncResult> {
  try {
    const limited = limitReader(reader, CONCURRENCY)
    const { files, diagnostics, folderIds } = await listScope(limited, rootId)

    const rootChanged = (await cache.getRootId()) !== rootId
    const cached = new Map(rootChanged ? [] : (await cache.list()).map((file) => [file.id, file]))
    const changed = files.filter((file) => {
      const previous = cached.get(file.id)
      return !previous || file.checksum === undefined || previous.checksum !== file.checksum || previous.path !== file.path
    })
    const writes = await Promise.all(changed.map((file) => refresh(limited, file, cached.get(file.id), diagnostics)))
    const listed = new Set(files.map((file) => file.id))
    const gone = [...cached.keys()].filter((id) => !listed.has(id))

    if (rootChanged) {
      await cache.clear()
      await cache.setRootId(rootId)
    }
    for (const entry of writes) if (entry) await cache.put(entry)
    for (const id of gone) await cache.delete(id)
    await cache.setMeta(SYNC_DIAGNOSTICS_KEY, JSON.stringify(diagnostics))
    await cache.setMeta(SCOPE_FOLDERS_KEY, JSON.stringify(folderIds))

    return { status: 'ok', read: changed.length, removed: gone.length, diagnostics }
  } catch (error) {
    if (isVaultError(error)) return { status: 'error', kind: error.kind, detail: error.detail }
    return { status: 'error', kind: 'offline', detail: String(error) }
  }
}
