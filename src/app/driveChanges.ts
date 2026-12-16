import { CHANGES_TOKEN_KEY, isVaultError, SCOPE_FOLDERS_KEY, SESSION_FOLDERS_KEY, type FileCache, type VaultChange, type VaultChanges } from '../ports'
import { changeTouchesScope } from './changes'

/** What a background refresh learns from the Drive changes: whether the scope moved, and the token to keep. */
export interface PendingChanges {
  touched: boolean
  newToken: string
}

/** IDs of the scope folders kept by the last sync, or null when absent or unreadable. */
async function storedScopeFolders(cache: FileCache): Promise<Set<string> | null> {
  try {
    const parsed: unknown = JSON.parse((await cache.getMeta(SCOPE_FOLDERS_KEY)) ?? 'null')
    return Array.isArray(parsed) ? new Set(parsed.filter((id): id is string => typeof id === 'string')) : null
  } catch {
    // Unreadable list (not JSON): the refresh syncs the whole scope instead, which rewrites it.
    // Allan sees nothing but a refresh that reads Drive a little longer.
    return null
  }
}

/** Whether one of the changes may alter the cache; null when the cache lacks what it takes to tell. */
async function changesTouchScope(cache: FileCache, changes: VaultChange[]): Promise<boolean | null> {
  const scopeFolders = await storedScopeFolders(cache)
  if (!scopeFolders) return null
  if (changes.length === 0) return false
  const cachedIds = new Set((await cache.list()).map((file) => file.id))
  return changes.some((change) => changeTouchesScope(change, cachedIds, scopeFolders))
}

/**
 * Lists the Drive changes since the stored token (AD-8); null when a full sync
 * is needed instead: another root cached, no token, a token Drive refuses, or
 * no stored scope to compare the changes with, or no session folder IDs (a cache
 * written before them: the full sync writes them, and the notes then fix their folder ID).
 */
export async function pendingChanges(cache: FileCache, vault: VaultChanges, rootId: string): Promise<PendingChanges | null> {
  if ((await cache.getRootId()) !== rootId) return null
  if ((await cache.getMeta(SESSION_FOLDERS_KEY)) === null) return null
  const token = await cache.getMeta(CHANGES_TOKEN_KEY)
  if (!token) return null
  let page
  try {
    page = await vault.listChanges(token)
  } catch (error) {
    // A token Drive refuses (expired, unknown): sync everything, then start from a new one.
    if (isVaultError(error) && error.kind === 'not-found') return null
    throw error
  }
  const touched = await changesTouchScope(cache, page.changes)
  return touched === null ? null : { touched, newToken: page.newToken }
}
