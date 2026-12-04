import { adventureAppearances, entityCards, placeLinks, sessionEntities, type EntityCard, type SessionEntities } from '../domain/entities'
import type { Outline, Preparation } from '../domain/preparation'
import { nameSearch, type NameHit } from '../domain/search'
import { buildVaultModel, proposedSession, type VaultDiagnostic, type VaultModel, type VaultSession } from '../domain/vault'
import { SYNC_DIAGNOSTICS_KEY, type FileCache } from '../ports'
import type { CurrentSession } from './currentSession'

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
  /**
   * Every card the panel can open, by entity key: the session entities, every sheet of the adventure
   * and every name the other sessions cite; each with its origin and excerpt, a place with its PNJ and sessions.
   */
  cards: ReadonlyMap<string, EntityCard>
  /** Key of the card a `[[…]]` target opens, or null when the link names none (AD-1: the UI calls the domain through here). */
  resolveLink: (target: string) => string | null
  /**
   * Cards whose name holds a word starting with each word of `query`, best first (at most 20), with their origin.
   * The index follows `cards`: rebuilt with each snapshot, never kept on the device (AD-8).
   */
  searchNames: (query: string) => NameHit[]
}

/** A session the picker offers: one that has a preparation (AD-10). */
export interface SessionChoice {
  number: number
  title: string
  /** True when the session has a `Compte-rendu.md` (« jouée »). */
  hasReport: boolean
  /** True for the session the application proposes (AD-10). */
  proposed: boolean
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
}

const EMPTY: VaultSnapshot = { cached: false, preparation: null, sessions: [], missingSession: null, diagnostics: [] }

function openPreparation(model: VaultModel, adventure: string, session: VaultSession): OpenedPreparation | null {
  if (!session.outline || !session.preparation) return null
  const entities = sessionEntities(model, session)
  // Built at each snapshot over the whole adventure, never kept on the device (AD-8).
  const appearances = adventureAppearances(model)
  const { cards, resolve } = entityCards(model, session, entities, appearances, placeLinks(model, appearances))
  return {
    adventure,
    sessionNumber: session.number,
    sessionTitle: session.title,
    sessionFolder: session.folder,
    outline: session.outline,
    content: session.preparation.preparation,
    entities,
    cards,
    resolveLink: resolve,
    searchNames: nameSearch(cards.values()),
  }
}

/** Diagnostics of the last successful sync, kept in the cache (empty when absent or unreadable). */
async function storedDiagnostics(cache: FileCache): Promise<VaultDiagnostic[]> {
  try {
    const parsed: unknown = JSON.parse((await cache.getMeta(SYNC_DIAGNOSTICS_KEY)) ?? '[]')
    return Array.isArray(parsed) ? (parsed as VaultDiagnostic[]) : []
  } catch {
    // Unreadable diagnostics (not JSON): Allan sees those of the model only, until the next sync rewrites them.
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
    const preparation = session ? openPreparation(model, adventure, session) : null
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
    return {
      cached: true,
      preparation,
      sessions,
      missingSession: session ? picked.missing : null,
      diagnostics,
    }
  } catch {
    // No usable IndexedDB (private browsing, blocked storage): behave as an empty cache.
    // The sync cannot write the cache either: Allan gets an empty screen with the offline
    // error (« Le grimoire est hors de portée… »), never a crash.
    return EMPTY
  }
}
