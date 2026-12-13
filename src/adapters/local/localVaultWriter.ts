// Test-only adapter (AD-12, conventions: Tests). It uses `node:fs` and must
// never be imported by code shipped to the browser.
import { createHash } from 'node:crypto'
import { stat, writeFile } from 'node:fs/promises'
import { VaultError, type VaultWriter } from '../../ports'
import { childId, journalMarks, resolveLocal, toLocalVaultError } from './localPaths'

/** `VaultWriter` over a folder of the local disk, with the IDs of `localVaultReader`. */
export function localVaultWriter(rootDir: string): VaultWriter {
  const resolve = (id: string) => resolveLocal(rootDir, id)

  return {
    async createText(folderId, name, text, options) {
      const id = childId(folderId, name)
      try {
        if (!name || /[/\\]/.test(name) || name === '.' || name === '..') throw new VaultError('forbidden', name)
        if (!(await stat(resolve(folderId))).isDirectory()) throw new VaultError('not-found', folderId)
        // `wx`: never replaces a file (Drive would add a second one; 3.12 handles duplicates).
        await writeFile(resolve(id), text, { encoding: 'utf8', flag: 'wx' })
      } catch (error) {
        throw toLocalVaultError(error, id)
      }
      const checksum = createHash('md5').update(text, 'utf8').digest('hex')
      if (!options?.journalMark) return { id, name: name.normalize('NFC'), isFolder: false, checksum }
      journalMarks(rootDir).add(id)
      return { id, name: name.normalize('NFC'), isFolder: false, checksum, journalMark: true }
    },

    async writeText(fileId, text) {
      try {
        if (!(await stat(resolve(fileId))).isFile()) throw new VaultError('not-found', fileId)
        await writeFile(resolve(fileId), text, 'utf8')
      } catch (error) {
        throw toLocalVaultError(error, fileId)
      }
    },

    async markJournal(fileId) {
      try {
        if (!(await stat(resolve(fileId))).isFile()) throw new VaultError('not-found', fileId)
      } catch (error) {
        throw toLocalVaultError(error, fileId)
      }
      journalMarks(rootDir).add(fileId)
    },
  }
}
