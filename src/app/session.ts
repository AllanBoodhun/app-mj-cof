import { createCurrentSession } from './currentSession'
import { toErrorState, type ErrorState } from './errorState'
import { createNoteSender } from './noteSender'
import { createNoteWatch } from './noteWatch'
import type { FrozenNote, NoteResult, SentNote } from './notes'
import { createSceneTracker, type TabRole } from './sceneTracker'
import { createSessionSync, type SyncState } from './sessionSync'
import type { SessionAppDeps } from './sessionDeps'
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
export { NOTE_SEND_TIMEOUT_MS } from './noteSender'
export type { PendingNotes } from './noteWatch'
export type { PlayingScene, SessionScenes, TabRole } from './sceneTracker'
export type { PollState, SyncState } from './sessionSync'
export type { SessionAppDeps } from './sessionDeps'
export type { TabScreen } from './tabScreen'
export { sameContent, type AdventureHome, type OpenedPreparation, type SessionChoice, type VaultSnapshot } from './snapshot'

/** What `addNote` gives: the note is kept on the device and `result` says how its first send went, or it is not kept. */
export type NoteAdded = { status: 'queued'; result: Promise<SentNote> } | Extract<NoteResult, { status: 'failed' }>

export type SignInResult = { status: 'ok' } | ({ status: 'error' } & ErrorState)

/**
 * Use cases of the session screen: sign in, show the cached vault, then sync
 * it with Drive (AD-8), and keep the current session and the scene being
 * played (AD-10).
 */
export function createSessionApp({ auth, vault, writer, outbox, cache, state, lock, tab, isOnline = () => true }: SessionAppDeps) {
  const sceneTracker = createSceneTracker({ state, lock })
  const current = createCurrentSession({ state, leads: () => sceneTracker.role() === 'leader' })
  const snapshot = (fix: boolean) => snapshotFromCache(cache, current, fix)
  const pollSnapshot = () => snapshotFromCache(cache, current, true, true)
  const { savedRootFolder, sync, poll, switchAdventure } = createSessionSync({ vault, cache, state, snapshot, pollSnapshot })
  const leads = () => Boolean(writer) && sceneTracker.role() === 'leader'
  const canSend = () => (!leads() ? 'forbidden' : isOnline() ? true : 'offline') as true | 'offline' | 'forbidden'
  const watch = createNoteWatch(outbox)
  const sender = createNoteSender({ outbox, vault, writer, cache, canSend, onPass: watch.notify })

  return {
    /** Scene being played and leading tab (AD-10). */
    ...sceneTracker,

    /** Screen this tab shows, home or session (story 3.8): kept across a reload of the tab only. */
    ...createTabScreen(tab),

    /** Asks to lead the session; `onRole` hears each change of role. A new leader keeps its fixed session (AD-10). */
    lead(onRole: (role: TabRole) => void): () => void {
      return sceneTracker.lead((role) => {
        if (role === 'leader') current.keep()
        onRole(role)
        // A tab that takes over sends what the tab before left in the outbox (AD-9).
        if (role === 'leader') void sender.send()
      })
    },

    /** The outbox seen by the status line: waiting notes, the answer to keep it, and its changes. */
    notes: { pending: watch.pending, storage: watch.storage, subscribe: watch.subscribe },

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
      void sender.send()
      return result
    },

    /**
     * Opens the adventure `name` (story 3.10) by a sync towards it, then sends the outbox.
     * Only the leading tab changes adventure: any other gets null, and nothing changes.
     */
    async chooseAdventure(rootRef: string, name: string): Promise<SyncState | null> {
      if (sceneTracker.role() !== 'leader') return null
      const result = await switchAdventure(rootRef, name)
      void sender.send()
      return result
    },

    /** `poll`, then a send of the outbox (AD-9: at each refresh). */
    async poll(rootRef: string) {
      const result = await poll(rootRef)
      void sender.send()
      return result
    },

    /** Sends the outbox now, e.g. when the network returns. Never rejects. */
    sendNotes: () => sender.send(),

    /**
     * Keeps a note frozen by `freezeNote` in the outbox, before any call to
     * Drive, then sends the outbox (AD-9, C5). The note goes to the journal of
     * the session frozen with it; `result` says how the first send that
     * handled it went. Only the leading tab notes (AD-10): any other role is
     * refused, nothing kept. Never rejects: a note the device cannot keep is
     * `failed` (`storage`), and its caller keeps it.
     */
    async addNote(note: FrozenNote): Promise<NoteAdded> {
      if (!leads()) return { status: 'failed', kind: 'forbidden' }
      // Asked once, at the first note, never at start-up (AD-9).
      watch.askToKeep()
      try {
        await outbox.add({ ...note, queuedAt: Date.now() })
      } catch (error) {
        return { status: 'failed', kind: 'storage', detail: String(error) }
      }
      const result = sender.result(note.id)
      void sender.send()
      watch.notify()
      return { status: 'queued', result }
    },
  }
}

export type SessionApp = ReturnType<typeof createSessionApp>
