/**
 * One vault file as kept on the device (AD-8): raw text only, never parsed
 * objects. The domain model is rebuilt from this text at every load.
 */
export interface CachedFile {
  /** Drive file ID. */
  id: string
  /** Path relative to the vault root, e.g. `Grimoire/Attaque surprise.md`. */
  path: string
  /** Checksum the text was read with; absent when the source gave none. */
  checksum?: string
  /** Creation time (ISO 8601), when the source gives it: the oldest journal wins (AD-9). */
  created?: string
  /** True when the file carries the journal mark (AD-9, story 3.12). */
  journalMark?: boolean
  text: string
}

/** What a cache keeps of a file: only the fields of `CachedFile`, an absent or false one left out. */
export function cachedFileOf(file: CachedFile): CachedFile {
  const { id, path, checksum, created, journalMark, text } = file
  const entry: CachedFile = { id, path, text }
  if (checksum !== undefined) entry.checksum = checksum
  if (created !== undefined) entry.created = created
  if (journalMark) entry.journalMark = true
  return entry
}

/** Local copy of the vault scope (AD-8). Failures are thrown as plain errors. */
export interface FileCache {
  list(): Promise<CachedFile[]>
  get(id: string): Promise<CachedFile | undefined>
  put(file: CachedFile): Promise<void>
  delete(id: string): Promise<void>
  /** Removes every cached file (e.g. when another vault root is opened). */
  clear(): Promise<void>
  /** ID of the root folder the cached files come from, or null. */
  getRootId(): Promise<string | null>
  setRootId(rootId: string): Promise<void>
  /** Small values kept beside the files (e.g. the last sync's diagnostics, as JSON), or null. */
  getMeta(key: string): Promise<string | null>
  setMeta(key: string, value: string): Promise<void>
}
