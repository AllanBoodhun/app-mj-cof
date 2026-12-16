import { ADVENTURES_DIR, PREPARATION_FILE, SESSIONS_DIR } from '../domain/glossary'
import { sameName } from '../domain/names'
import { VaultError, type RequestOptions, type VaultEntry, type VaultReader } from '../ports'

/** The session a note goes to, as fixed when it was taken (AD-9). */
export interface NoteFolderSession {
  adventure: string
  sessionFolder: string
  /** Drive ID of the session folder; absent for notes of older versions. */
  sessionFolderId?: string
}

/** ID of the folder named `name` inside `folderId`; `not-found` when there is none. */
async function childFolder(vault: VaultReader, folderId: string, name: string, options: RequestOptions): Promise<string> {
  const entry = (await vault.listChildren(folderId, options)).find((e) => e.isFolder && sameName(e.name, name))
  if (!entry) throw new VaultError('not-found', name)
  return entry.id
}

/**
 * The session folder of a note and its children. With the folder ID fixed
 * with the note, that folder, whatever its name or root now, provided it still
 * shows its `Préparation.md` (a folder in the trash lists empty): else
 * `not-found`. Without one (a note of an older version), the folder found by
 * its names below `rootId`, as before.
 */
export async function noteFolder(
  vault: VaultReader,
  rootId: string,
  session: NoteFolderSession,
  options: RequestOptions,
): Promise<{ folderId: string; entries: VaultEntry[] }> {
  let folderId = session.sessionFolderId
  if (folderId) {
    const entries = await vault.listChildren(folderId, options)
    if (!entries.some((e) => !e.isFolder && sameName(e.name, PREPARATION_FILE)))
      throw new VaultError('not-found', session.sessionFolder)
    return { folderId, entries }
  }
  folderId = rootId
  for (const name of [ADVENTURES_DIR, session.adventure, SESSIONS_DIR, session.sessionFolder]) {
    folderId = await childFolder(vault, folderId, name, options)
  }
  return { folderId, entries: await vault.listChildren(folderId, options) }
}
