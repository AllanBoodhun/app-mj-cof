export interface VaultEntry {
  id: string
  name: string
  isFolder: boolean
  /** Content checksum (Drive `md5Checksum`); absent for folders and native Google files. */
  checksum?: string
}

/** Read-only access to the vault (R1). Failures are thrown as `VaultError`. */
export interface VaultReader {
  listChildren(folderId: string): Promise<VaultEntry[]>
  readText(fileId: string): Promise<string>
}
