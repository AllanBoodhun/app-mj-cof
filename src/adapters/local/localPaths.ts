// Test-only (AD-12): path rule shared by the local vault reader and writer.
import { isAbsolute, join, normalize, resolve, sep } from 'node:path'
import { VaultError } from '../../ports'

/**
 * ID of the vault root. It has the shape of a Drive folder ID so that
 * `SessionApp.sync` accepts it; every other ID is a path relative to the root.
 */
export const LOCAL_ROOT_ID = 'local-vault-root'

/** Absolute path of an ID under `rootDir`; a path leaving the root is `not-found`. */
export function resolveLocal(rootDir: string, id: string): string {
  const relative = id === LOCAL_ROOT_ID ? '' : id
  const clean = normalize(relative)
  if (isAbsolute(relative) || clean.split(sep).includes('..')) throw new VaultError('not-found', id)
  return join(rootDir, clean)
}

/** ID of `name` inside folder `folderId`. */
export const childId = (folderId: string, name: string) => (folderId === LOCAL_ROOT_ID ? name : `${folderId}/${name}`)

/**
 * A file system failure as a `VaultError`: `forbidden` for a refused access or
 * a file that already exists, else `not-found`.
 */
export function toLocalVaultError(error: unknown, id: string): VaultError {
  if (error instanceof VaultError) return error
  const code = (error as { code?: string } | null)?.code
  return new VaultError(code === 'EACCES' || code === 'EPERM' || code === 'EEXIST' ? 'forbidden' : 'not-found', id)
}

/**
 * Journal marks of a vault root, by file ID, shared by the reader and the
 * writer of that root. Kept in memory: the test adapters never write any
 * extra file into the vault folder.
 */
const marksByRoot = new Map<string, Set<string>>()

export function journalMarks(rootDir: string): Set<string> {
  const key = resolve(rootDir)
  let marks = marksByRoot.get(key)
  if (!marks) marksByRoot.set(key, (marks = new Set()))
  return marks
}
