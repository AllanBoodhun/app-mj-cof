export interface VaultEntry {
  id: string
  name: string
  isFolder: boolean
}

/** Read-only access to the vault (R1). Failures are thrown as `VaultError`. */
export interface VaultReader {
  listChildren(folderId: string): Promise<VaultEntry[]>
  readText(fileId: string): Promise<string>
}
