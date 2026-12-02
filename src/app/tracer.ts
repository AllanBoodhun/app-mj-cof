import { entityCards, sessionEntities, type EntityCard, type SessionEntities } from '../domain/entities'
import { parseFolderRef } from '../domain/folderRef'
import type { Outline, Preparation } from '../domain/preparation'
import { buildVaultModel, latestPreparedSession, type VaultDiagnostic } from '../domain/vault'
import {
  isVaultError,
  type AuthSession,
  type FileCache,
  type LocalState,
  type TabLock,
  type VaultChange,
  type VaultChanges,
  type VaultErrorKind,
  type VaultReader,
} from '../ports'
import { changeTouchesScope } from './changes'
import { createSceneTracker } from './sceneTracker'
import { SCOPE_FOLDERS_KEY, SYNC_DIAGNOSTICS_KEY, syncVault } from './syncVault'

export type { VaultErrorKind } from '../ports'
export type { VaultDiagnostic } from '../domain/vault'
export type { PlayingScene, SessionScenes, TabRole } from './sceneTracker'

export type SignInResult = { status: 'ok' } | { status: 'error'; kind: VaultErrorKind; detail?: string }

export interface OpenedPreparation {
  adventure: string
  sessionNumber: number
  sessionTitle: string
  /** Name of the session folder, e.g. `02 - Le pont`. */
  sessionFolder: string
  outline: Outline
  /** The whole analysed preparation, as built by the vault model (no new analysis). */
  content: Preparation
  /** PJ, PNJ, places, factions and names of the session, for the session panel (AD-6). */
  entities: SessionEntities
  /** Every card the panel can open, by entity key: the session entities and every sheet of the adventure. */
  cards: ReadonlyMap<string, EntityCard>
  /** Key of the card a `[[…]]` target opens, or null when the link names none (AD-1: the UI calls the domain through here). */
  resolveLink: (target: string) => string | null
}

/** What the device knows of the vault, built from the cache alone. */
export interface VaultSnapshot {
  /** False when nothing has been cached yet on this device. */
  cached: boolean
  /** Session to show, or null when the vault has no preparation. */
  preparation: OpenedPreparation | null
  diagnostics: VaultDiagnostic[]
}

/** Result of a sync: the snapshot is always there, rebuilt from the cache even after a failure. */
export type SyncState =
  | { status: 'ok'; snapshot: VaultSnapshot }
  | { status: 'error'; kind: VaultErrorKind; detail?: string; snapshot: VaultSnapshot }

/**
 * Result of a background refresh (lot 10). `unchanged`: nothing on screen to
 * rebuild; `ok`: files were read again or removed; `busy`: a sync or another
 * refresh was already running, nothing was asked of Drive. No snapshot on an
 * error: the screen keeps what it shows.
 */
export type PollState =
  | { status: 'unchanged' }
  | { status: 'busy' }
  | { status: 'ok'; snapshot: VaultSnapshot }
  | { status: 'error'; kind: VaultErrorKind; detail?: string }

export interface TracerDeps {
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

const ROOT_FOLDER_KEY = 'vault-root'
/** `FileCache` meta key holding the Drive page token the next refresh lists changes from (lot 10). */
export const CHANGES_TOKEN_KEY = 'changes-token'
const EMPTY: VaultSnapshot = { cached: false, preparation: null, diagnostics: [] }

/** Diagnostics of the last successful sync, kept in the cache (empty when absent or unreadable). */
async function storedDiagnostics(cache: FileCache): Promise<VaultDiagnostic[]> {
  try {
    const parsed: unknown = JSON.parse((await cache.getMeta(SYNC_DIAGNOSTICS_KEY)) ?? '[]')
    return Array.isArray(parsed) ? (parsed as VaultDiagnostic[]) : []
  } catch {
    return []
  }
}

/** IDs of the scope folders kept by the last sync, or null when absent or unreadable. */
async function storedScopeFolders(cache: FileCache): Promise<Set<string> | null> {
  try {
    const parsed: unknown = JSON.parse((await cache.getMeta(SCOPE_FOLDERS_KEY)) ?? 'null')
    return Array.isArray(parsed) ? new Set(parsed.filter((id): id is string => typeof id === 'string')) : null
  } catch {
    return null
  }
}

/** Each diagnostic once: the sync and the model both report the adventure choice. */
function unique(diagnostics: VaultDiagnostic[]): VaultDiagnostic[] {
  const seen = new Set<string>()
  return diagnostics.filter(({ message, path }) => {
    const key = `${path ?? ''}\u0000${message}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/**
 * Use cases of the reading slice: sign in, show the cached vault, then sync it
 * with Drive (AD-8), and keep the scene being played (AD-10).
 */
export function createTracer({ auth, vault, cache, state, lock, isOnline = () => true }: TracerDeps) {
  async function loadFromCache(): Promise<VaultSnapshot> {
    try {
      const files = await cache.list()
      const extra = await storedDiagnostics(cache)
      if (files.length === 0) return { ...EMPTY, diagnostics: extra }
      const model = buildVaultModel(files)
      const session = latestPreparedSession(model)
      let preparation: OpenedPreparation | null = null
      if (model.adventure && session?.outline && session.preparation) {
        const entities = sessionEntities(model, session)
        const { cards, resolve } = entityCards(model, session, entities)
        preparation = {
          adventure: model.adventure,
          sessionNumber: session.number,
          sessionTitle: session.title,
          sessionFolder: session.folder,
          outline: session.outline,
          content: session.preparation.preparation,
          entities,
          cards,
          resolveLink: resolve,
        }
      }
      return { cached: true, preparation, diagnostics: unique([...extra, ...model.diagnostics]) }
    } catch {
      // No usable IndexedDB (private browsing, blocked storage): behave as an empty cache.
      return EMPTY
    }
  }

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

  async function refresh(rootId: string): Promise<PollState> {
    try {
      const changes = await pendingChanges(rootId)
      if (changes && !changes.touched) {
        await cache.setMeta(CHANGES_TOKEN_KEY, changes.newToken)
        return { status: 'unchanged' }
      }
      // Taken before the full sync, so that a change made during it is seen at the next refresh.
      const newToken = changes?.newToken ?? (await vault.startPageToken())
      const result = await syncVault({ reader: vault, cache }, rootId)
      if (result.status === 'error') {
        if (result.kind === 'auth-expired') auth.invalidate()
        return result
      }
      await cache.setMeta(CHANGES_TOKEN_KEY, newToken)
      if (result.read + result.removed === 0) return { status: 'unchanged' }
      return { status: 'ok', snapshot: await loadFromCache() }
    } catch (error) {
      if (isVaultError(error)) {
        if (error.kind === 'auth-expired') auth.invalidate()
        return { status: 'error', kind: error.kind, detail: error.detail }
      }
      return { status: 'error', kind: 'offline', detail: String(error) }
    }
  }

  return {
    /** Scene being played and leading tab (AD-10). */
    ...createSceneTracker({ state, lock }),

    isSignedIn: () => auth.isSignedIn(),
    isOnline,

    async signIn(): Promise<SignInResult> {
      try {
        await auth.signIn()
        return { status: 'ok' }
      } catch (error) {
        if (isVaultError(error)) return { status: 'error', kind: error.kind, detail: error.detail }
        return { status: 'error', kind: 'forbidden', detail: String(error) }
      }
    },

    savedRootFolder: (): string => state.get(ROOT_FOLDER_KEY) ?? '',

    /** Shows what the device already has, without waiting for Drive or Google. */
    loadFromCache,

    /** Lists the scope in Drive, reads what changed, then rebuilds the model from the cache. */
    async sync(rootRef: string): Promise<SyncState> {
      const rootId = parseFolderRef(rootRef)
      if (!rootId) return { status: 'error', kind: 'not-found', snapshot: await loadFromCache() }
      state.set(ROOT_FOLDER_KEY, rootId)
      return exclusive(async (): Promise<SyncState> => {
        // The page token the next refresh starts from; without one, that refresh syncs everything.
        const token = await vault.startPageToken().catch(() => null)
        const result = await syncVault({ reader: vault, cache }, rootId)
        if (result.status === 'ok') {
          if (token) await cache.setMeta(CHANGES_TOKEN_KEY, token).catch(() => undefined)
          return { status: 'ok', snapshot: await loadFromCache() }
        }
        if (result.kind === 'auth-expired') auth.invalidate()
        return { ...result, snapshot: await loadFromCache() }
      })
    },

    /**
     * Background refresh (AD-8, lot 10): lists the Drive changes since the
     * stored page token and syncs only when one touches the scope. Without a
     * token, or with one Drive refuses, syncs everything and takes a new one.
     */
    async poll(rootRef: string): Promise<PollState> {
      const rootId = parseFolderRef(rootRef)
      if (!rootId) return { status: 'error', kind: 'not-found' }
      if (pending > 0) return { status: 'busy' }
      return exclusive(() => refresh(rootId))
    },
  }
}

export type Tracer = ReturnType<typeof createTracer>
