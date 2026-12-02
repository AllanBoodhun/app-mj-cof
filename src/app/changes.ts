import type { VaultChange } from '../ports'

/**
 * Whether a Drive change may alter what the cache holds (AD-8, lot 10): it
 * touches a cached file, a folder of the scope, or a file inside one of them.
 * A removed file has no parents: it counts only when it is cached or a folder
 * of the scope.
 */
export function changeTouchesScope(
  change: VaultChange,
  cachedIds: ReadonlySet<string>,
  scopeFolderIds: ReadonlySet<string>,
): boolean {
  if (cachedIds.has(change.fileId) || scopeFolderIds.has(change.fileId)) return true
  return change.parents?.some((parent) => scopeFolderIds.has(parent)) ?? false
}
