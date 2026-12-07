import type { AuthSession, FileCache, LocalState, TabLock, VaultChanges, VaultReader } from '../ports'
import { createCurrentSession } from './currentSession'
import { toErrorState, type ErrorState } from './errorState'
import { createSceneTracker, type TabRole } from './sceneTracker'
import { createSessionSync } from './sessionSync'
import { snapshotFromCache } from './snapshot'

export type { NameHit } from '../domain/search'
export type { RuleCard, RuleHit } from '../domain/ruleSearch'
export type { SessionCard, SessionHit } from '../domain/sessionSearch'
export type { CardOf, SearchHit } from './search'
export { syntheticKey } from '../domain/cardKeys'
export type { VaultErrorKind } from '../ports'
export type { PlayingScene, SessionScenes, TabRole } from './sceneTracker'
export type { PollState, SyncState } from './sessionSync'
export { sameContent, type OpenedPreparation, type SessionChoice, type VaultSnapshot } from './snapshot'

export type SignInResult = { status: 'ok' } | ({ status: 'error' } & ErrorState)

export interface SessionAppDeps {
  auth: AuthSession
  /** The vault and its change feed (AD-1: both through the vault reader port). */
  vault: VaultReader & VaultChanges
  cache: FileCache
  state: LocalState
  /** Lock that lets one tab lead the session (AD-10). */
  lock: TabLock
  /** Network status as the browser sees it; assumed online when absent. */
  isOnline?: () => boolean
}

/**
 * Use cases of the session screen: sign in, show the cached vault, then sync
 * it with Drive (AD-8), and keep the current session and the scene being
 * played (AD-10).
 */
export function createSessionApp({ auth, vault, cache, state, lock, isOnline = () => true }: SessionAppDeps) {
  const sceneTracker = createSceneTracker({ state, lock })
  const current = createCurrentSession({ state, leads: () => sceneTracker.role() === 'leader' })
  const snapshot = (fix: boolean) => snapshotFromCache(cache, current, fix)
  const pollSnapshot = () => snapshotFromCache(cache, current, true, true)
  const { savedRootFolder, sync, poll } = createSessionSync({ vault, cache, state, snapshot, pollSnapshot })

  return {
    /** Scene being played and leading tab (AD-10). */
    ...sceneTracker,

    /**
     * Asks to lead the session; `onRole` hears each change of role. A tab that
     * becomes the leader keeps on the device the session it has fixed (AD-10).
     */
    lead(onRole: (role: TabRole) => void): () => void {
      return sceneTracker.lead((role) => {
        if (role === 'leader') current.keep()
        onRole(role)
      })
    },

    isSignedIn: () => auth.isSignedIn(),
    isOnline,

    async signIn(): Promise<SignInResult> {
      try {
        await auth.signIn()
        return { status: 'ok' }
      } catch (error) {
        return { status: 'error', ...toErrorState(error, 'forbidden') }
      }
    },

    savedRootFolder,

    /**
     * Shows what the device already has, without waiting for Drive or Google:
     * the kept session, else the proposed one. Not fixed yet: the first sync
     * fixes it (and keeps it, in the leading tab).
     */
    loadFromCache: () => snapshot(false),

    /**
     * Opens session `number` of the open adventure and fixes it (AD-10), from
     * the cache alone. The leading tab keeps it on the device; a read-only (or
     * not yet leading) tab only changes what it shows.
     */
    chooseSession: (number: number) => snapshot(current.choose(number)),

    sync,
    poll,
  }
}

export type SessionApp = ReturnType<typeof createSessionApp>
