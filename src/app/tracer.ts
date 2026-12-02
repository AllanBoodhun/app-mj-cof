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
  type VaultErrorKind,
  type VaultReader,
} from '../ports'
import { createSceneTracker } from './sceneTracker'
import { SYNC_DIAGNOSTICS_KEY, syncVault } from './syncVault'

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

export interface TracerDeps {
  auth: AuthSession
  vault: VaultReader
  cache: FileCache
  state: LocalState
  /** Lock that lets one tab lead the session (AD-10). */
  lock: TabLock
  /** Network status as the browser sees it; assumed online when absent. */
  isOnline?: () => boolean
}

const ROOT_FOLDER_KEY = 'vault-root'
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
      const result = await syncVault({ reader: vault, cache }, rootId)
      if (result.status === 'ok') return { status: 'ok', snapshot: await loadFromCache() }
      if (result.kind === 'auth-expired') auth.invalidate()
      return { ...result, snapshot: await loadFromCache() }
    },
  }
}

export type Tracer = ReturnType<typeof createTracer>
