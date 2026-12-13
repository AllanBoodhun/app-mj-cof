import type { VaultEntry } from '../../ports'

const FOLDER_MIME = 'application/vnd.google-apps.folder'

/** Drive `appProperties` of the journal mark (AD-9, story 3.12). */
export const JOURNAL_MARK = { cofMj: 'journal' } as const

/** Fields of a Drive file the reader and the writer ask for. */
export const FILE_FIELDS = 'id,name,mimeType,md5Checksum,createdTime,appProperties'

/** A Drive v3 file resource, limited to `FILE_FIELDS`. */
export interface DriveFile {
  id: string
  name: string
  mimeType?: string
  md5Checksum?: string
  createdTime?: string
  appProperties?: Record<string, string>
}

/** The vault entry of a Drive file: folder flag, checksum, creation time and journal mark. */
export function toVaultEntry(file: DriveFile): VaultEntry {
  const entry: VaultEntry = { id: file.id, name: file.name, isFolder: file.mimeType === FOLDER_MIME }
  if (file.md5Checksum) entry.checksum = file.md5Checksum
  if (file.createdTime) entry.created = file.createdTime
  if (file.appProperties?.cofMj === JOURNAL_MARK.cofMj) entry.journalMark = true
  return entry
}
