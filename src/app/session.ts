import type { AuthSession, FileCache, LocalState, TabLock, VaultChanges, VaultReader, VaultWriter } from '../ports'
import { createCurrentSession } from './currentSession'
import { toErrorState, type ErrorState } from './errorState'
import { addNote, type FrozenNote, type NoteResult } from './notes'
import { createSceneTracker, type TabRole } from './sceneTracker'
import { createSessionSync } from './sessionSync'
import { snapshotFromCache } from './snapshot'

export type { NameHit } from '../domain/search'
export type { RuleCard, RuleHit } from '../domain/ruleSearch'
export type { SessionCard, SessionHit } from '../domain/sessionSearch'
export type { CardOf, SearchHit } from './search'
export { syntheticKey } from '../domain/cardKeys'
export type { VaultErrorKind } from '../ports'
export { cleanSceneTitle } from '../domain/journal'
export { freezeNote, type FrozenNote, type NoteResult, type NoteSession } from './notes'
export type { PlayingScene, SessionScenes, TabRole } from './sceneTracker'
export type { PollState, SyncState } from './sessionSync'
export { sameContent, type OpenedPreparation, type SessionChoice, type VaultSnapshot } from './snapshot'

/** A note without answer after this long fails as `offline` for its caller (the queue still waits for it). */
export const NOTE_SEND_TIMEOUT_MS = 20_000

/** `send`, or an `offline` failure if it has not settled `NOTE_SEND_TIMEOUT_MS` after now; `onExpire` hears the timeout. */
function withTimeout(send: Promise<NoteResult>, onExpire: () => void): Promise<NoteResult> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<NoteResult>((resolve) => {
    timer = setTimeout(() => {
      onExpire()
      resolve({ status: 'failed', kind: 'offline', detail: 'timeout' })
    }, NOTE_SEND_TIMEOUT_MS)
  })
  return Promise.race([send, timeout]).finally(() => clearTimeout(timer))
}

const EXPIRED: NoteResult = { status: 'failed', kind: 'offline', detail: 'timeout' }

export type SignInResult = { status: 'ok' } | ({ status: 'error' } & ErrorState)

export interface SessionAppDeps {
  auth: AuthSession
  /** The vault and its change feed (AD-1: both through the vault reader port). */
  vault: VaultReader & VaultChanges
  cache: FileCache
  state: LocalState
  /** Lock that lets one tab lead the session (AD-10). */
  lock: TabLock
  /** Writes the session journal (AD-9); without it, no note is ever written. */
  writer?: VaultWriter
  /** Network status as the browser sees it; assumed online when absent. */
  isOnline?: () => boolean
}

/**
 * Use cases of the session screen: sign in, show the cached vault, then sync
 * it with Drive (AD-8), and keep the current session and the scene being
 * played (AD-10).
 */
export function createSessionApp({ auth, vault, writer, cache, state, lock, isOnline = () => true }: SessionAppDeps) {
  const sceneTracker = createSceneTracker({ state, lock })
  const current = createCurrentSession({ state, leads: () => sceneTracker.role() === 'leader' })
  const snapshot = (fix: boolean) => snapshotFromCache(cache, current, fix)
  const pollSnapshot = () => snapshotFromCache(cache, current, true, true)
  const { savedRootFolder, sync, poll } = createSessionSync({ vault, cache, state, snapshot, pollSnapshot })
  /** Last note sent: each note waits for the one before, so two writes never cross. */
  let noteQueue: Promise<unknown> = Promise.resolve()

  async function sendNote(note: FrozenNote): Promise<NoteResult> {
    try {
      if (!writer || sceneTracker.role() !== 'leader') return { status: 'failed', kind: 'forbidden' }
      if (!isOnline()) return { status: 'failed', kind: 'offline' }
      // The root the shown files come from (not the chosen one, which may differ after a failed sync).
      const rootId = await cache.getRootId()
      if (!rootId) return { status: 'failed', kind: 'not-found' }
      return await addNote({ vault, writer, rootId }, note)
    } catch (error) {
      return { status: 'failed', ...toErrorState(error, 'offline') }
    }
  }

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

    /**
     * Adds a note frozen by `freezeNote` to the `Journal.md` of the session
     * frozen with it (AD-9), once the notes sent before are done. Only the
     * leading tab writes (AD-10): any other role is refused before any call to
     * Drive. Never rejects: any failure is a `failed` result with its kind.
     * Without answer `NOTE_SEND_TIMEOUT_MS` after this call, the caller gets
     * `offline`. The queue still waits for the real send, so that two writes
     * never overlap (a late one would erase the notes saved meanwhile); a note
     * whose time ran out while it waited is skipped, never written.
     */
    addNote(note: FrozenNote): Promise<NoteResult> {
      let expired = false
      const send = noteQueue.then(() => (expired ? EXPIRED : sendNote(note)))
      noteQueue = send
      return withTimeout(send, () => (expired = true))
    },
  }
}

export type SessionApp = ReturnType<typeof createSessionApp>
