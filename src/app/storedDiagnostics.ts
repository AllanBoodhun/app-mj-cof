import type { VaultDiagnostic } from '../domain/vault'
import { ADVENTURES_KEY, SESSION_FOLDERS_KEY, SYNC_DIAGNOSTICS_KEY, type FileCache } from '../ports'

/** Diagnostics of the last successful sync, kept in the cache (empty when absent or unreadable). */
export async function storedDiagnostics(cache: FileCache): Promise<VaultDiagnostic[]> {
  try {
    const parsed: unknown = JSON.parse((await cache.getMeta(SYNC_DIAGNOSTICS_KEY)) ?? '[]')
    return Array.isArray(parsed) ? (parsed as VaultDiagnostic[]) : []
  } catch {
    // Unreadable diagnostics (not JSON): Allan sees those of the model only, until the next sync rewrites them.
    return []
  }
}

/** Each diagnostic once: the sync and the model both report the adventure choice. */
export function unique(diagnostics: VaultDiagnostic[]): VaultDiagnostic[] {
  const seen = new Set<string>()
  return diagnostics.filter(({ message, path }) => {
    const key = `${path ?? ''}\u0000${message}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/**
 * The adventures the last successful sync found, and the kept one it missed (story 3.10).
 * Without a readable meta (a cache older than the story), only the adventure open.
 */
export async function storedAdventures(cache: FileCache, open: string): Promise<{ names: string[]; missing: string | null }> {
  try {
    const parsed = JSON.parse((await cache.getMeta(ADVENTURES_KEY)) ?? 'null') as { names?: unknown; missing?: unknown } | null
    const names = Array.isArray(parsed?.names) ? parsed.names.filter((name): name is string => typeof name === 'string') : []
    const missing = typeof parsed?.missing === 'string' ? parsed.missing : null
    return { names: names.length > 0 ? names : [open], missing }
  } catch {
    return { names: [open], missing: null }
  }
}

/**
 * The Drive ID of each session folder the last successful sync walked, by path (AD-9).
 * Empty without a readable meta (a cache older than the story): the notes then have no folder ID.
 */
export async function storedSessionFolders(cache: FileCache): Promise<Record<string, string>> {
  try {
    const parsed: unknown = JSON.parse((await cache.getMeta(SESSION_FOLDERS_KEY)) ?? '{}')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
  } catch {
    return {}
  }
}
