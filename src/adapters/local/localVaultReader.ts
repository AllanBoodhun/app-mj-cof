// Test-only adapter (AD-12, conventions: Tests). It uses `node:fs` and must
// never be imported by code shipped to the browser.
import { createHash } from 'node:crypto'
import { readdir, readFile, stat } from 'node:fs/promises'
import type { VaultEntry, VaultReader } from '../../ports'
import { childId, journalMarks, LOCAL_ROOT_ID, resolveLocal, toLocalVaultError } from './localPaths'

export { LOCAL_ROOT_ID }

/** `VaultReader` over a folder of the local disk, e.g. `fixtures/vault-exemple`. */
export function localVaultReader(rootDir: string): VaultReader {
  const resolve = (id: string) => resolveLocal(rootDir, id)
  const toVaultError = toLocalVaultError

  return {
    async listChildren(folderId) {
      try {
        const dirents = await readdir(resolve(folderId), { withFileTypes: true })
        const entries = await Promise.all(
          dirents.map(async (d): Promise<VaultEntry> => {
            const id = childId(folderId, d.name)
            const entry: VaultEntry = { id, name: d.name.normalize('NFC'), isFolder: d.isDirectory() }
            // Like Drive's md5Checksum: lets tests check that only changed files are read again.
            if (entry.isFolder) return entry
            entry.checksum = createHash('md5').update(await readFile(resolve(id))).digest('hex')
            // Like Drive's createdTime: the birth time, or the last change where the disk keeps none.
            const { birthtimeMs, mtimeMs } = await stat(resolve(id))
            entry.created = new Date(birthtimeMs > 0 ? birthtimeMs : mtimeMs).toISOString()
            if (journalMarks(rootDir).has(id)) entry.journalMark = true
            return entry
          }),
        )
        return entries.sort((a, b) => a.name.localeCompare(b.name, 'fr'))
      } catch (error) {
        throw toVaultError(error, folderId)
      }
    },
    async readText(fileId) {
      try {
        return await readFile(resolve(fileId), 'utf8')
      } catch (error) {
        throw toVaultError(error, fileId)
      }
    },
  }
}
