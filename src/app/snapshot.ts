import type { JournalLine } from '../domain/journal'
import type { Block, Preparation } from '../domain/preparation'
import { buildVaultModel, lastPlayedSession, proposedSession, type VaultDiagnostic } from '../domain/vault'
import type { FileCache } from '../ports'
import type { CurrentSession } from './currentSession'
import { openPreparation, type OpenedPreparation } from './openPreparation'
import { storedAdventures, storedDiagnostics, storedSessionFolders, unique } from './storedDiagnostics'

export type { OpenedPreparation } from './openPreparation'

/** A session the picker offers: one that has a preparation (AD-10). */
export interface SessionChoice {
  number: number
  title: string
  /** True when the session has a `Compte-rendu.md` (« jouée »). */
  hasReport: boolean
  /** True for the session the application proposes (AD-10). */
  proposed: boolean
}

/** What the adventure home shows (story 3.8): the adventure and the sections of its `Aventure.md`. */
export interface AdventureHome {
  adventure: string
  /** Every adventure of the vault, by alphabetical order (story 3.10); a menu offers them from two. */
  adventures: string[]
  /** The adventure kept on the device but gone from the vault, replaced by `adventure`; absent otherwise. */
  missingAdventure?: string
  lastEvent: Block[]
  threads: Block[]
  /** The journal of the last session played (AD-10, story 3.9), when it has a line; absent otherwise. */
  journal?: { number: number; lines: JournalLine[] }
}

/** What the device knows of the vault, built from the cache alone. */
export interface VaultSnapshot {
  /** False when nothing has been cached yet on this device. */
  cached: boolean
  /** Current session (AD-10), or null when the vault has no preparation. */
  preparation: OpenedPreparation | null
  /** Sessions that have a preparation, from the highest `NN` to the lowest. */
  sessions: SessionChoice[]
  /** `NN` of the kept session that left the vault, replaced by the proposed one; null otherwise. */
  missingSession: number | null
  diagnostics: VaultDiagnostic[]
  /** The adventure home, when an adventure is open; absent otherwise. */
  home?: AdventureHome
}

const EMPTY: VaultSnapshot = { cached: false, preparation: null, sessions: [], missingSession: null, diagnostics: [] }

/** Whether two preparations hold the same content, so that the screen can keep the one it shows. */
export function sameContent(a: Preparation, b: Preparation): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b)
}

/**
 * Builds the snapshot from the cache alone; `fix` fixes the current session
 * (a sync, a refresh, a choice). With `poll` (a background refresh), the first
 * build in a row that misses the fixed session (its folder, its preparation,
 * or the parts of its preparation) gives null: the screen keeps what it shows
 * and nothing is fixed nor kept on the device.
 */
export function snapshotFromCache(cache: FileCache, current: CurrentSession, fix: boolean): Promise<VaultSnapshot>
export function snapshotFromCache(cache: FileCache, current: CurrentSession, fix: boolean, poll: true): Promise<VaultSnapshot | null>
export async function snapshotFromCache(
  cache: FileCache,
  current: CurrentSession,
  fix: boolean,
  poll = false,
): Promise<VaultSnapshot | null> {
  try {
    const files = await cache.list()
    const extra = await storedDiagnostics(cache)
    if (files.length === 0) return { ...EMPTY, diagnostics: extra }
    const model = buildVaultModel(files)
    const diagnostics = unique([...extra, ...model.diagnostics])
    const { adventure } = model
    current.show(adventure)
    if (!adventure) return { ...EMPTY, cached: true, diagnostics }
    const picked = current.pick(model, adventure)
    const session = picked.session
    const preparation = session ? openPreparation(model, adventure, session, await storedSessionFolders(cache)) : null
    if (poll) {
      const fixed = current.fixedNumber(adventure)
      const found = fixed !== null && session?.number === fixed && preparation !== null && preparation.content.parts.length > 0
      if (found) current.present()
      else if (fixed !== null && current.absent()) return null
    }
    if (fix && session) current.fix(adventure, session, picked.missing)
    const proposed = proposedSession(model)?.number
    const sessions = model.sessions
      .filter((s) => s.hasPreparation)
      .reverse()
      .map((s) => ({ number: s.number, title: s.title, hasReport: s.hasReport, proposed: s.number === proposed }))
    const played = lastPlayedSession(model)
    const { names, missing } = await storedAdventures(cache, adventure)
    const home: AdventureHome = { adventure, adventures: names, lastEvent: model.recap?.lastEvent ?? [], threads: model.recap?.threads ?? [] }
    if (missing) home.missingAdventure = missing
    if (played && played.journal.length > 0) home.journal = { number: played.number, lines: played.journal }
    return {
      cached: true,
      preparation,
      sessions,
      missingSession: session ? picked.missing : null,
      diagnostics,
      home,
    }
  } catch {
    // No usable IndexedDB (private browsing, blocked storage): behave as an empty cache.
    // The sync cannot write the cache either: Allan gets an empty screen with the offline
    // error (« Le grimoire est hors de portée… »), never a crash.
    return EMPTY
  }
}
