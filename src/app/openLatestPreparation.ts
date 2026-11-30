import { parseFolderRef } from '../domain/folderRef'
import { ADVENTURES_DIR, PREPARATION_FILE, SESSIONS_DIR } from '../domain/glossary'
import { sameName } from '../domain/names'
import { extractOutline, type Outline } from '../domain/preparation'
import { sortSessionsLatestFirst } from '../domain/sessions'
import { isVaultError, type VaultEntry, type VaultErrorKind, type VaultReader } from '../ports'

export interface OpenedPreparation {
  adventure: string
  sessionNumber: number
  sessionTitle: string
  /** Name of the session folder, e.g. `02 - Le pont`. */
  sessionFolder: string
  outline: Outline
}

export type PreparationState =
  | { status: 'ok'; preparation: OpenedPreparation }
  | { status: 'none' }
  | { status: 'error'; kind: VaultErrorKind; detail?: string }

interface SessionCandidate extends VaultEntry {
  adventure: string
}

function findFolder(entries: VaultEntry[], name: string): VaultEntry | undefined {
  return entries.find((entry) => entry.isFolder && sameName(entry.name, name))
}

async function listSessionFolders(reader: VaultReader, adventure: VaultEntry) {
  const sessionsDir = findFolder(await reader.listChildren(adventure.id), SESSIONS_DIR)
  if (!sessionsDir) return []
  const folders = (await reader.listChildren(sessionsDir.id)).filter((entry) => entry.isFolder)
  return folders.map((folder): SessionCandidate => ({ ...folder, adventure: adventure.name }))
}

async function findLatest(reader: VaultReader, rootId: string): Promise<PreparationState> {
  const adventuresDir = findFolder(await reader.listChildren(rootId), ADVENTURES_DIR)
  if (!adventuresDir) return { status: 'none' }

  const adventures = (await reader.listChildren(adventuresDir.id)).filter((e) => e.isFolder)
  const perAdventure = await Promise.all(adventures.map((a) => listSessionFolders(reader, a)))

  // Highest integer NN first; skip a session folder that has no preparation yet.
  for (const session of sortSessionsLatestFirst(perAdventure.flat())) {
    const files = await reader.listChildren(session.id)
    const file = files.find((entry) => !entry.isFolder && sameName(entry.name, PREPARATION_FILE))
    if (!file) continue
    const markdown = await reader.readText(file.id)
    return {
      status: 'ok',
      preparation: {
        adventure: session.adventure,
        sessionNumber: session.number,
        sessionTitle: session.title,
        sessionFolder: session.name,
        outline: extractOutline(markdown),
      },
    }
  }
  return { status: 'none' }
}

/**
 * Opens the `Préparation.md` of the session with the highest `NN` found under
 * `Aventures/*\/Séances/*\/` of the given root folder (ID or Drive URL).
 */
export async function openLatestPreparation(
  reader: VaultReader,
  rootRef: string,
): Promise<PreparationState> {
  const rootId = parseFolderRef(rootRef)
  if (!rootId) return { status: 'error', kind: 'not-found' }
  try {
    return await findLatest(reader, rootId)
  } catch (error) {
    if (isVaultError(error)) return { status: 'error', kind: error.kind, detail: error.detail }
    return { status: 'error', kind: 'offline', detail: String(error) }
  }
}
