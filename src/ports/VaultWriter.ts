import type { VaultEntry } from './VaultReader'

/**
 * Write access to the vault (AD-3, AD-9): the application only ever writes a
 * session's `Journal.md`. Failures are thrown as `VaultError`; a write either
 * replaces the whole text or leaves the file as it was.
 */
export interface VaultWriter {
  /** Creates the text file `name` in folder `folderId`; never creates a folder. */
  createText(folderId: string, name: string, text: string): Promise<VaultEntry>
  /** Replaces the whole text of an existing file. */
  writeText(fileId: string, text: string): Promise<void>
}
