import type { VaultDiagnostic } from '../domain/vault'
import {
  ADVENTURES_KEY,
  isVaultError,
  SCOPE_FOLDERS_KEY,
  SESSION_FOLDERS_KEY,
  SYNC_DIAGNOSTICS_KEY,
  type CachedFile,
  type FileCache,
  type VaultErrorKind,
  type VaultReader,
} from '../ports'
import { toErrorState, type ErrorState } from './errorState'
import { limitReader } from './limitReader'
import { listScope, type ScopeFile } from './listScope'

export interface SyncDeps {
  reader: VaultReader
  cache: FileCache
}

export type SyncResult =
  | {
      status: 'ok'
      read: number
      removed: number
      diagnostics: VaultDiagnostic[]
      /** The adventure opened, and the wanted one it replaced when it is missing (story 3.10). */
      adventure: string | null
      missing: string | null
    }
  | ({ status: 'error' } & ErrorState)

/** Drive calls (listings and reads) in flight at the same time, to stay well under Drive's rate limits. */
const CONCURRENCY = 4
/** Per-file failures after which the last valid version is kept (AD-6). */
const UNREADABLE: ReadonlySet<VaultErrorKind> = new Set(['not-found', 'forbidden'])

/** What the listing says of a file besides its text: path, creation time and journal mark. */
function withListing(entry: CachedFile, file: ScopeFile): CachedFile {
  const next: CachedFile = { id: entry.id, path: file.path, text: entry.text }
  if (entry.checksum !== undefined) next.checksum = entry.checksum
  if (file.created !== undefined) next.created = file.created
  if (file.journalMark) next.journalMark = true
  return next
}

/** Whether the listing gives the cached entry another path, creation time or journal mark. */
function relisted(previous: CachedFile, file: ScopeFile): boolean {
  return previous.path !== file.path || previous.created !== file.created || !!previous.journalMark !== !!file.journalMark
}

/** Whether the file is read again: new, without checksum, or its checksum or path changed. */
function outdated(previous: CachedFile | undefined, file: ScopeFile): boolean {
  return !previous || file.checksum === undefined || previous.checksum !== file.checksum || previous.path !== file.path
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
    return cached && relisted(cached, file) ? withListing(cached, file) : null
  }
  if (!text.trim()) {
    if (cached?.text.trim()) {
      // The old checksum stays, so the file is read again at the next sync.
      diagnostics.push({ message: 'Fichier vide dans Drive : sa dernière version est conservée', path: file.path })
      return withListing(cached, file)
    }
    diagnostics.push({ message: 'Fichier vide dans Drive', path: file.path })
  }
  const entry = withListing({ id: file.id, path: file.path, text }, file)
  if (file.checksum !== undefined) entry.checksum = file.checksum
  return entry
}

/**
 * Brings the cache in line with the vault (AD-8): lists the scope of the adventure
 * `wanted` (else the first, story 3.10), reads only
 * files whose checksum or path changed, updates without reading those whose
 * creation time or journal mark alone changed, and removes files no longer listed.
 * Every listing and read happens first; the cache is only written once all of
 * them succeeded, so a failed sync leaves it (and its root) exactly as it was.
 */
export async function syncVault({ reader, cache }: SyncDeps, rootId: string, wanted: string | null = null): Promise<SyncResult> {
  try {
    const limited = limitReader(reader, CONCURRENCY)
    const { files, diagnostics, folderIds, sessionFolders, adventure, adventures, missing } = await listScope(limited, rootId, wanted)

    const rootChanged = (await cache.getRootId()) !== rootId
    const cached = new Map(rootChanged ? [] : (await cache.list()).map((file) => [file.id, file]))
    const changed = files.filter((file) => outdated(cached.get(file.id), file))
    const writes = await Promise.all(changed.map((file) => refresh(limited, file, cached.get(file.id), diagnostics)))
    // A mark set or removed alone (story 3.12) changes no checksum: the cached text stays, its listing follows.
    for (const file of files) {
      const previous = cached.get(file.id)
      if (previous && !outdated(previous, file) && relisted(previous, file)) writes.push(withListing(previous, file))
    }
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
    await cache.setMeta(SESSION_FOLDERS_KEY, JSON.stringify(sessionFolders))
    await cache.setMeta(ADVENTURES_KEY, JSON.stringify({ names: adventures, missing }))

    return { status: 'ok', read: changed.length, removed: gone.length, diagnostics, adventure, missing }
  } catch (error) {
    return { status: 'error', ...toErrorState(error, 'offline') }
  }
}
