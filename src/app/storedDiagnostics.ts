import type { VaultDiagnostic } from '../domain/vault'
import { SYNC_DIAGNOSTICS_KEY, type FileCache } from '../ports'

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
