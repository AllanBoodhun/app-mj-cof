// Test-only adapter (AD-12, conventions: Tests). It uses `node:fs` and must
// never be imported by code shipped to the browser.
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { isAbsolute, join, normalize, sep } from 'node:path'
import { VaultError, type VaultEntry, type VaultReader } from '../../ports'

/**
 * ID of the vault root. It has the shape of a Drive folder ID so that
 * `SessionApp.sync` accepts it; every other ID is a path relative to the root.
 */
export const LOCAL_ROOT_ID = 'local-vault-root'

/** `VaultReader` over a folder of the local disk, e.g. `fixtures/vault-exemple`. */
export function localVaultReader(rootDir: string): VaultReader {
  function resolve(id: string): string {
    const relative = id === LOCAL_ROOT_ID ? '' : id
    const clean = normalize(relative)
    if (isAbsolute(relative) || clean.split(sep).includes('..')) throw new VaultError('not-found', id)
    return join(rootDir, clean)
  }

  function toVaultError(error: unknown, id: string): VaultError {
    if (error instanceof VaultError) return error
    const code = (error as { code?: string } | null)?.code
    return new VaultError(code === 'EACCES' || code === 'EPERM' ? 'forbidden' : 'not-found', id)
  }

  return {
    async listChildren(folderId) {
      try {
        const dirents = await readdir(resolve(folderId), { withFileTypes: true })
        const base = folderId === LOCAL_ROOT_ID ? '' : folderId
        const entries = await Promise.all(
          dirents.map(async (d): Promise<VaultEntry> => {
            const id = base ? `${base}/${d.name}` : d.name
            const entry: VaultEntry = { id, name: d.name.normalize('NFC'), isFolder: d.isDirectory() }
            // Like Drive's md5Checksum: lets tests check that only changed files are read again.
            if (!entry.isFolder) entry.checksum = createHash('md5').update(await readFile(resolve(id))).digest('hex')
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
