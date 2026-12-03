import { parseFolderRef } from '../domain/folderRef'
import {
  isVaultError,
  type AuthSession,
  type FileCache,
  type LocalState,
  type VaultChange,
  type VaultChanges,
  type VaultErrorKind,
  type VaultReader,
} from '../ports'
import { changeTouchesScope } from './changes'
import type { VaultSnapshot } from './snapshot'
import { SCOPE_FOLDERS_KEY, syncVault } from './syncVault'

/** Result of a sync: the snapshot is always there, rebuilt from the cache even after a failure. */
export type SyncState =
  | { status: 'ok'; snapshot: VaultSnapshot }
  | { status: 'error'; kind: VaultErrorKind; detail?: string; snapshot: VaultSnapshot }

/**
 * Result of a background refresh. `unchanged`: nothing on screen to rebuild,
 * or the fixed session is missing for the first time in a row (the screen keeps it);
 * `ok`: files were read again or removed; `busy`: a sync or another refresh
 * was already running, nothing was asked of Drive. No snapshot on an error:
 * the screen keeps what it shows.
 */
export type PollState =
  | { status: 'unchanged' }
  | { status: 'busy' }
  | { status: 'ok'; snapshot: VaultSnapshot }
  | { status: 'error'; kind: VaultErrorKind; detail?: string }

export interface SessionSyncDeps {
  auth: AuthSession
  vault: VaultReader & VaultChanges
  cache: FileCache
  state: LocalState
  /** Rebuilds the snapshot from the cache; `fix` fixes the current session. */
  snapshot: (fix: boolean) => Promise<VaultSnapshot>
  /**
   * Rebuilds the snapshot for a background refresh and fixes the current
   * session; null the first time in a row the fixed session is missing.
   */
  pollSnapshot: () => Promise<VaultSnapshot | null>
}

const ROOT_FOLDER_KEY = 'vault-root'
/** `FileCache` meta key holding the Drive page token the next refresh lists changes from. */
export const CHANGES_TOKEN_KEY = 'changes-token'

/** IDs of the scope folders kept by the last sync, or null when absent or unreadable. */
async function storedScopeFolders(cache: FileCache): Promise<Set<string> | null> {
  try {
    const parsed: unknown = JSON.parse((await cache.getMeta(SCOPE_FOLDERS_KEY)) ?? 'null')
    return Array.isArray(parsed) ? new Set(parsed.filter((id): id is string => typeof id === 'string')) : null
  } catch {
    return null
  }
}

/** Sync with Drive on demand, and background refresh from the Drive changes (AD-8). */
export function createSessionSync({ auth, vault, cache, state, snapshot, pollSnapshot }: SessionSyncDeps) {
  /** Set when a refresh missed the fixed session: the next one rebuilds the snapshot even without a change. */
  let recheck = false
  // Syncs and refreshes never overlap: each waits for the one running (a refresh skips instead).
  let running: Promise<unknown> = Promise.resolve()
  let pending = 0
  function exclusive<T>(task: () => Promise<T>): Promise<T> {
    pending += 1
    const next = running.then(task).finally(() => {
      pending -= 1
    })
    running = next.catch(() => undefined)
    return next
  }

  /** Whether one of the changes may alter the cache; null when the cache lacks what it takes to tell. */
  async function changesTouchScope(changes: VaultChange[]): Promise<boolean | null> {
    const scopeFolders = await storedScopeFolders(cache)
    if (!scopeFolders) return null
    if (changes.length === 0) return false
    const cachedIds = new Set((await cache.list()).map((file) => file.id))
    return changes.some((change) => changeTouchesScope(change, cachedIds, scopeFolders))
  }

  /** Lists the changes since the stored token; null when a full sync is needed instead. */
  async function pendingChanges(rootId: string): Promise<{ touched: boolean; newToken: string } | null> {
    if ((await cache.getRootId()) !== rootId) return null
    const token = await cache.getMeta(CHANGES_TOKEN_KEY)
    if (!token) return null
    let page
    try {
      page = await vault.listChanges(token)
    } catch (error) {
      // A token Drive refuses (expired, unknown): sync everything, then start from a new one.
      if (isVaultError(error) && error.kind === 'not-found') return null
      throw error
    }
    const touched = await changesTouchScope(page.changes)
    return touched === null ? null : { touched, newToken: page.newToken }
  }

  /** The refreshed snapshot; `unchanged` (and a recheck at the next refresh) when it misses the fixed session. */
  async function rebuild(): Promise<PollState> {
    const next = await pollSnapshot()
    recheck = next === null
    return next ? { status: 'ok', snapshot: next } : { status: 'unchanged' }
  }

  async function refresh(rootId: string): Promise<PollState> {
    try {
      const changes = await pendingChanges(rootId)
      if (changes && !changes.touched) {
        await cache.setMeta(CHANGES_TOKEN_KEY, changes.newToken)
        return recheck ? await rebuild() : { status: 'unchanged' }
      }
      // Taken before the full sync, so that a change made during it is seen at the next refresh.
      const newToken = changes?.newToken ?? (await vault.startPageToken())
      const result = await syncVault({ reader: vault, cache }, rootId)
      if (result.status === 'error') {
        if (result.kind === 'auth-expired') auth.invalidate()
        return result
      }
      await cache.setMeta(CHANGES_TOKEN_KEY, newToken)
      if (result.read + result.removed === 0 && !recheck) return { status: 'unchanged' }
      return await rebuild()
    } catch (error) {
      if (isVaultError(error)) {
        if (error.kind === 'auth-expired') auth.invalidate()
        return { status: 'error', kind: error.kind, detail: error.detail }
      }
      return { status: 'error', kind: 'offline', detail: String(error) }
    }
  }

  return {
    savedRootFolder: (): string => state.get(ROOT_FOLDER_KEY) ?? '',

    /** Lists the scope in Drive, reads what changed, then rebuilds the model from the cache. */
    async sync(rootRef: string): Promise<SyncState> {
      const rootId = parseFolderRef(rootRef)
      if (!rootId) return { status: 'error', kind: 'not-found', snapshot: await snapshot(false) }
      state.set(ROOT_FOLDER_KEY, rootId)
      return exclusive(async (): Promise<SyncState> => {
        // The page token the next refresh starts from; without one, that refresh syncs everything.
        const token = await vault.startPageToken().catch(() => null)
        const result = await syncVault({ reader: vault, cache }, rootId)
        // The snapshot built below shows what the cache holds: no refresh needs to look again.
        recheck = false
        if (result.status === 'ok') {
          if (token) await cache.setMeta(CHANGES_TOKEN_KEY, token).catch(() => undefined)
          return { status: 'ok', snapshot: await snapshot(true) }
        }
        if (result.kind === 'auth-expired') auth.invalidate()
        return { ...result, snapshot: await snapshot(true) }
      })
    },

    /**
     * Background refresh (AD-8): lists the Drive changes since the stored page
     * token and syncs only when one touches the scope. Without a token, or with
     * one Drive refuses, syncs everything and takes a new one.
     */
    async poll(rootRef: string): Promise<PollState> {
      const rootId = parseFolderRef(rootRef)
      if (!rootId) return { status: 'error', kind: 'not-found' }
      if (pending > 0) return { status: 'busy' }
      return exclusive(() => refresh(rootId))
    },
  }
}
