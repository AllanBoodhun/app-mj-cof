import { createCurrentSession } from './currentSession'
import { toErrorState, type ErrorState } from './errorState'
import { createSceneTracker, leadsTab, type TabRole } from './sceneTracker'
import { createSessionSync, type SyncState } from './sessionSync'
import type { SessionAppDeps } from './sessionDeps'
import { createSessionNotes } from './sessionNotes'
import { snapshotFromCache } from './snapshot'
import { createTabScreen } from './tabScreen'

export type { NameHit } from '../domain/search'
export type { NoteCard, NoteHit } from '../domain/noteSearch'
export type { RuleCard, RuleHit } from '../domain/ruleSearch'
export type { SessionCard, SessionHit } from '../domain/sessionSearch'
export type { CardOf, SearchHit } from './search'
export { syntheticKey } from '../domain/cardKeys'
export type { StoragePersistence, VaultErrorKind } from '../ports'
export { cleanSceneTitle } from '../domain/journal'
export { freezeNote, type FrozenNote, type NoteFailureKind, type NoteResult, type NoteSession, type SentNote } from './notes'
export { NOTE_SEND_GUARD_MS, NOTE_SEND_TIMEOUT_MS } from './noteSender'
export type { PendingNotes } from './noteWatch'
export type { PlayingScene, SessionScenes, TabRole } from './sceneTracker'
export { leadsTab } from './sceneTracker'
export type { PollState, SyncState } from './sessionSync'
export type { SessionAppDeps } from './sessionDeps'
export type { NoteAdded } from './sessionNotes'
export type { TabScreen } from './tabScreen'
export { sameContent, type AdventureHome, type OpenedPreparation, type SessionChoice, type VaultSnapshot } from './snapshot'

export type SignInResult = { status: 'ok' } | ({ status: 'error' } & ErrorState)

/**
 * Use cases of the session screen: sign in, show the cached vault, then sync
 * it with Drive (AD-8), and keep the current session and the scene being
 * played (AD-10).
 */
export function createSessionApp({ auth, vault, writer, outbox, cache, state, lock, tab, isOnline = () => true }: SessionAppDeps) {
  const sceneTracker = createSceneTracker({ state, lock })
  const current = createCurrentSession({ state, leads: () => leadsTab(sceneTracker.role()) })
  const snapshot = (fix: boolean) => snapshotFromCache(cache, current, fix)
  const pollSnapshot = () => snapshotFromCache(cache, current, true, true)
  const { savedRootFolder, sync, poll, switchAdventure } = createSessionSync({ vault, cache, state, snapshot, pollSnapshot })
  const leads = () => Boolean(writer) && leadsTab(sceneTracker.role())
  // The outbox of the notes (AD-9): `send` follows every refresh, and the new leader.
  const { send, ...noteCases } = createSessionNotes({ outbox, vault, writer, cache, state, leads, isOnline })

  return {
    /** Scene being played and leading tab (AD-10). */
    ...sceneTracker,

    /** Screen this tab shows, home or session (story 3.8): kept across a reload of the tab only. */
    ...createTabScreen(tab),

    /** Asks to lead the session; `onRole` hears each change of role. A new leader keeps its fixed session (AD-10). */
    lead(onRole: (role: TabRole) => void): () => void {
      return sceneTracker.lead((role) => {
        if (leadsTab(role)) current.keep()
        onRole(role)
        // A tab that takes over sends what the tab before left in the outbox (AD-9).
        if (leadsTab(role)) void send()
      })
    },

    /** The outbox of the notes: `notes`, `sendNotes` and `addNote` (AD-9). */
    ...noteCases,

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
     * Shows what the device already has, without waiting for Drive or Google: the kept
     * session, else the proposed one. Not fixed yet: the first sync fixes it (and keeps it).
     */
    loadFromCache: () => snapshot(false),

    /**
     * Opens session `number` of the open adventure and fixes it (AD-10), from
     * the cache alone. The leading tab keeps it on the device; a read-only (or
     * not yet leading) tab only changes what it shows.
     */
    chooseSession: (number: number) => snapshot(current.choose(number)),

    /** `sync`, then a send of the outbox (AD-9: at each refresh). */
    async sync(rootRef: string) {
      const result = await sync(rootRef)
      void send()
      return result
    },

    /**
     * Opens the adventure `name` (story 3.10) by a sync towards it, then sends the outbox.
     * Only the leading tab changes adventure: any other gets null, and nothing changes.
     */
    async chooseAdventure(rootRef: string, name: string): Promise<SyncState | null> {
      if (!leadsTab(sceneTracker.role())) return null
      const result = await switchAdventure(rootRef, name)
      void send()
      return result
    },

    /** `poll`, then a send of the outbox (AD-9: at each refresh). */
    async poll(rootRef: string) {
      const result = await poll(rootRef)
      void send()
      return result
    },
  }
}

export type SessionApp = ReturnType<typeof createSessionApp>
