export interface VaultEntry {
  id: string
  name: string
  isFolder: boolean
  /** Content checksum (Drive `md5Checksum`); absent for folders and native Google files. */
  checksum?: string
  /** Creation time (ISO 8601, Drive `createdTime`), when the source gives it. */
  created?: string
  /** True when the file carries the journal mark (Drive `appProperties.cofMj = "journal"`, AD-9). */
  journalMark?: boolean
}

/** Lets a caller abort the requests of a call; an aborted call fails as `offline`. Ignored by local sources. */
export interface RequestOptions {
  signal?: AbortSignal
}

/** Read-only access to the vault (R1). Failures are thrown as `VaultError`. */
export interface VaultReader {
  listChildren(folderId: string, options?: RequestOptions): Promise<VaultEntry[]>
  readText(fileId: string, options?: RequestOptions): Promise<string>
}

/** One change reported by the change feed (Drive `changes.list`). */
export interface VaultChange {
  fileId: string
  /** True when the file was deleted, trashed, or is no longer visible. */
  removed: boolean
  /** Folders holding the file, when the source reports them (never for a removed file). */
  parents?: string[]
}

export interface VaultChangePage {
  changes: VaultChange[]
  /** Token to pass to the next `listChanges` call. */
  newToken: string
}

/**
 * What changed in the vault since a page token (AD-8), part of the
 * vault reader port. Failures are thrown as `VaultError`; a token the source
 * refuses (expired or unknown) is reported as `not-found`, after which the
 * caller syncs the whole scope and takes a new token.
 */
export interface VaultChanges {
  /** Token marking "now": `listChanges` called with it reports later changes only. */
  startPageToken(): Promise<string>
  /** Every change since `token`, all pages read. */
  listChanges(token: string): Promise<VaultChangePage>
}
