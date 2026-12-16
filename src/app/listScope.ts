import { ADVENTURE_FILE, ADVENTURES_DIR, GRIMOIRE_DIR, SESSIONS_DIR } from '../domain/glossary'
import { journalDuplicates } from '../domain/journalFile'
import { sameName } from '../domain/names'
import { isMarkdownFile } from '../domain/paths'
import { chooseAdventure, isInScope, type VaultDiagnostic } from '../domain/vault'
import type { VaultEntry, VaultReader } from '../ports'

/** A file of the scope, as Drive lists it. */
export interface ScopeFile {
  id: string
  path: string
  checksum?: string
  /** Creation time (ISO 8601), when Drive gives it. */
  created?: string
  /** True when the file carries the journal mark (AD-9). */
  journalMark?: boolean
}

const findFolder = (entries: VaultEntry[], name: string) => entries.find((e) => e.isFolder && sameName(e.name, name))

/** What a walk gathers besides the files: the folders walked, and the diagnostics of the session folders. */
interface WalkFound {
  folderIds: string[]
  diagnostics: VaultDiagnostic[]
  /** Drive ID of each session folder, by path (NFC). */
  sessionFolders: Record<string, string>
}

/** True for `Aventures/<aventure>/Séances/<séance>`. */
function isSessionFolder(path: string): boolean {
  const segments = path.split('/')
  return segments.length === 4 && sameName(segments[0], ADVENTURES_DIR) && sameName(segments[2], SESSIONS_DIR)
}

/** Every `.md` file below the given entries; other files are never read. A session folder's duplicate journals are reported. */
async function walk(reader: VaultReader, entries: VaultEntry[], prefix: string, found: WalkFound): Promise<ScopeFile[]> {
  const duplicates = isSessionFolder(prefix) ? journalDuplicates(prefix, entries) : null
  if (duplicates) found.diagnostics.push(duplicates)
  const files: ScopeFile[] = entries
    .filter((entry) => !entry.isFolder && isMarkdownFile(entry.name))
    .map(({ id, name, checksum, created, journalMark }) => ({
      id,
      path: `${prefix}/${name.normalize('NFC')}`,
      checksum,
      created,
      journalMark,
    }))
  const folders = entries.filter((entry) => entry.isFolder)
  found.folderIds.push(...folders.map((folder) => folder.id))
  const nested = await Promise.all(
    folders.map(async (folder) => {
      const path = `${prefix}/${folder.name.normalize('NFC')}`
      if (isSessionFolder(path)) found.sessionFolders[path] = folder.id
      return walk(reader, await reader.listChildren(folder.id), path, found)
    }),
  )
  return [...files, ...nested.flat()]
}

/**
 * Lists the scope (AD-2): `.md` files of one adventure, the one wanted when it is
 * in the vault, else the first (story 3.10), and of `Grimoire/`, with checksums.
 * Also gives every adventure of the vault, the wanted one when it is missing, and
 * the Drive ID of each session folder walked, by path.
 */
export async function listScope(reader: VaultReader, rootId: string, wanted: string | null = null) {
  const root = await reader.listChildren(rootId)
  const adventuresDir = findFolder(root, ADVENTURES_DIR)
  const grimoireDir = findFolder(root, GRIMOIRE_DIR)
  const folderIds = [rootId]
  if (adventuresDir) folderIds.push(adventuresDir.id)
  if (grimoireDir) folderIds.push(grimoireDir.id)

  const folders = adventuresDir ? (await reader.listChildren(adventuresDir.id)).filter((e) => e.isFolder) : []
  // Every adventure folder: an `Aventure.md` added to another one changes the adventure chosen.
  folderIds.push(...folders.map((folder) => folder.id))
  const listings = await Promise.all(folders.map((folder) => reader.listChildren(folder.id)))
  const { adventure, adventures, missing, diagnostics } = chooseAdventure(
    folders.map((folder, index) => ({
      name: folder.name,
      hasAdventureFile: listings[index].some((e) => !e.isFolder && sameName(e.name, ADVENTURE_FILE)),
    })),
    wanted,
  )

  const found: WalkFound = { folderIds, diagnostics: [], sessionFolders: {} }
  const chosen = folders.findIndex((folder) => adventure !== null && sameName(folder.name, adventure))
  const [adventureFiles, grimoireFiles] = await Promise.all([
    chosen >= 0
      ? walk(reader, listings[chosen], `${ADVENTURES_DIR}/${folders[chosen].name.normalize('NFC')}`, found)
      : [],
    grimoireDir ? reader.listChildren(grimoireDir.id).then((entries) => walk(reader, entries, GRIMOIRE_DIR, found)) : [],
  ])
  const files = [...adventureFiles, ...grimoireFiles].filter((file) => isInScope(file.path, adventure))
  // Folders are walked in parallel: sorted by path, the diagnostics are the same from one sync to the next.
  const journals = found.diagnostics.sort((a, b) => (a.path ?? '').localeCompare(b.path ?? ''))
  const { sessionFolders } = found
  return { files, diagnostics: [...diagnostics, ...journals], folderIds, sessionFolders, adventure, adventures, missing }
}
