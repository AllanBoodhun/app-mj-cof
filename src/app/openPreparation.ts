import { adventureAppearances, entityCards, placeLinks, sessionEntities, type EntityCard, type SessionEntities } from '../domain/entities'
import { ADVENTURES_DIR, SESSIONS_DIR } from '../domain/glossary'
import type { JournalLine } from '../domain/journal'
import { sameName } from '../domain/names'
import type { Outline, Preparation } from '../domain/preparation'
import type { VaultModel, VaultSession } from '../domain/vault'
import { adventureSearch, type AdventureSearch } from './search'

/** A session open on screen; its searches (`AdventureSearch`) follow `cards` and the whole adventure. */
export interface OpenedPreparation extends AdventureSearch {
  adventure: string
  sessionNumber: number
  sessionTitle: string
  /** Name of the session folder, e.g. `02 - Le pont`. */
  sessionFolder: string
  /** Drive ID of the session folder, as the last sync kept it (AD-9); absent when unknown. */
  sessionFolderId?: string
  outline: Outline
  /** The whole analysed preparation, as built by the vault model (no new analysis). */
  content: Preparation
  /** Lines of the session's journal (AD-9), as the vault model reads them: the scene being played is deduced from them (AD-10). */
  journal: readonly JournalLine[]
  /** PJ, PNJ, places, factions and names of the session, for the session panel (AD-6). */
  entities: SessionEntities
  /**
   * Every card the panel can open, by entity key: the session entities, every sheet of the adventure
   * and every name the other sessions cite; each with its origin and excerpt, a place with its PNJ and sessions.
   */
  cards: ReadonlyMap<string, EntityCard>
}

/** The ID of folder `Aventures/<adventure>/Séances/<folder>` among the kept session folders, by name. */
function folderId(folders: Readonly<Record<string, string>>, adventure: string, folder: string): string | undefined {
  const wanted = [ADVENTURES_DIR, adventure, SESSIONS_DIR, folder]
  const found = Object.entries(folders).find(([path]) => {
    const segments = path.split('/')
    return segments.length === wanted.length && segments.every((segment, i) => sameName(segment, wanted[i]))
  })
  return found?.[1]
}

/** The session opened on screen, or null when it has no preparation; `folders` are the kept session folder IDs. */
export function openPreparation(
  model: VaultModel,
  adventure: string,
  session: VaultSession,
  folders: Readonly<Record<string, string>> = {},
): OpenedPreparation | null {
  if (!session.outline || !session.preparation) return null
  const entities = sessionEntities(model, session)
  // Built at each snapshot over the whole adventure, never kept on the device (AD-8).
  const appearances = adventureAppearances(model)
  const { cards, resolve } = entityCards(model, session, entities, appearances, placeLinks(model, appearances))
  const opened: OpenedPreparation = {
    adventure,
    sessionNumber: session.number,
    sessionTitle: session.title,
    sessionFolder: session.folder,
    outline: session.outline,
    content: session.preparation.preparation,
    journal: session.journal,
    entities,
    cards,
    ...adventureSearch(model, cards, resolve),
  }
  const id = folderId(folders, adventure, session.folder)
  if (id) opened.sessionFolderId = id
  return opened
}
