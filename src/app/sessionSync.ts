import { parseFolderRef } from '../domain/folderRef'
import { CHANGES_TOKEN_KEY, CHOSEN_ADVENTURE, CHOSEN_ROOT_FOLDER, SYNC_DIAGNOSTICS_KEY, type FileCache, type LocalState, type VaultChanges, type VaultReader } from '../ports'
import { pendingChanges } from './driveChanges'
import { toErrorState, type ErrorState } from './errorState'
import type { VaultSnapshot } from './snapshot'
import { syncVault } from './syncVault'

/** Result of a sync: the snapshot is always there, rebuilt from the cache even after a failure. */
export type SyncState = { status: 'ok'; snapshot: VaultSnapshot } | ({ status: 'error'; snapshot: VaultSnapshot } & ErrorState)

/**
 * Result of a background refresh. `unchanged`: nothing on screen to rebuild,
 * or the fixed session is missing for the first time in a row (the screen keeps it);
 * `ok`: files were read again or removed, or the sync diagnostics changed;
 * `busy`: a sync or another refresh was already running, nothing was asked of
 * Drive. No snapshot on an error: the screen keeps what it shows.
 */
export type PollState =
  | { status: 'unchanged' }
  | { status: 'busy' }
  | { status: 'ok'; snapshot: VaultSnapshot }
  | ({ status: 'error' } & ErrorState)

export interface SessionSyncDeps {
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

/** Sync with Drive on demand, and background refresh from the Drive changes (AD-8). */
export function createSessionSync({ vault, cache, state, snapshot, pollSnapshot }: SessionSyncDeps) {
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
    // Only the queue forgets the failure, so that the next task still runs; its caller gets it from `next`.
    running = next.catch(() => undefined)
    return next
  }

  /** The refreshed snapshot; `unchanged` (and a recheck at the next refresh) when it misses the fixed session. */
  async function rebuild(): Promise<PollState> {
    const next = await pollSnapshot()
    recheck = next === null
    return next ? { status: 'ok', snapshot: next } : { status: 'unchanged' }
  }

  async function refresh(rootId: string): Promise<PollState> {
    try {
      const changes = await pendingChanges(cache, vault, rootId)
      if (changes && !changes.touched) {
        await cache.setMeta(CHANGES_TOKEN_KEY, changes.newToken)
        return recheck ? await rebuild() : { status: 'unchanged' }
      }
      // Taken before the full sync, so that a change made during it is seen at the next refresh.
      const newToken = changes?.newToken ?? (await vault.startPageToken())
      const diagnosticsBefore = await cache.getMeta(SYNC_DIAGNOSTICS_KEY)
      const result = await syncVault({ reader: vault, cache }, rootId, state.get(CHOSEN_ADVENTURE))
      if (result.status === 'error') return result
      keepOpened(result)
      await cache.setMeta(CHANGES_TOKEN_KEY, newToken)
      // A change of metadata only (a journal mark) reads no file, yet may change the diagnostics shown.
      const diagnosticsChanged = (await cache.getMeta(SYNC_DIAGNOSTICS_KEY)) !== diagnosticsBefore
      if (result.read + result.removed === 0 && !recheck && !diagnosticsChanged) return { status: 'unchanged' }
      return await rebuild()
    } catch (error) {
      // An expired Google token was already forgotten by the Drive adapter, which saw the 401.
      return { status: 'error', ...toErrorState(error, 'offline') }
    }
  }

  /**
   * After a successful sync towards `wanted` (story 3.10): the adventure opened becomes the kept one
   * when the wanted one is missing (the meta keeps the message until the next full sync), else `chosen`, given
   * by a change of adventure only: a plain sync never writes back a value another tab may have just changed.
   */
  function keepOpened(result: { adventure: string | null; missing: string | null }, chosen: string | null = null) {
    const kept = result.missing ? result.adventure : chosen
    if (kept !== null) state.set(CHOSEN_ADVENTURE, kept)
  }

  /** Syncs everything towards the adventure wanted, then rebuilds the snapshot and fixes the current session. */
  async function fullSync(rootId: string, wanted: string | null, chosen = false): Promise<SyncState> {
    // The page token the next refresh starts from. Without one (Drive unreachable for this
    // call only), that refresh syncs everything: Allan only waits a little longer once.
    const token = await vault.startPageToken().catch(() => null)
    const result = await syncVault({ reader: vault, cache }, rootId, wanted)
    // The snapshot built below shows what the cache holds: no refresh needs to look again.
    recheck = false
    if (result.status === 'ok') {
      keepOpened(result, chosen ? wanted : null)
      // A token not kept costs the same as no token at all (see above); the sync itself succeeded.
      if (token) await cache.setMeta(CHANGES_TOKEN_KEY, token).catch(() => undefined)
      return { status: 'ok', snapshot: await snapshot(true) }
    }
    return { ...result, snapshot: await snapshot(true) }
  }

  return {
    savedRootFolder: (): string => state.get(CHOSEN_ROOT_FOLDER) ?? '',

    /** Lists the scope in Drive, reads what changed, then rebuilds the model from the cache. */
    async sync(rootRef: string): Promise<SyncState> {
      const rootId = parseFolderRef(rootRef)
      if (!rootId) return { status: 'error', kind: 'not-found', snapshot: await snapshot(false) }
      state.set(CHOSEN_ROOT_FOLDER, rootId)
      return exclusive(() => fullSync(rootId, state.get(CHOSEN_ADVENTURE)))
    },

    /**
     * Syncs towards the adventure `name` (story 3.10): Drive is read again, and the
     * choice is kept on the device only once the sync succeeded. A failure leaves
     * the cache, the adventure it holds and the kept choice as they were.
     */
    async switchAdventure(rootRef: string, name: string): Promise<SyncState> {
      const rootId = parseFolderRef(rootRef)
      if (!rootId) return { status: 'error', kind: 'not-found', snapshot: await snapshot(false) }
      return exclusive(() => fullSync(rootId, name, true))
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
