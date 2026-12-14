import { VaultError, type AuthSession, type VaultWriter } from '../../ports'
import { FILE_FIELDS, JOURNAL_MARK, toVaultEntry, type DriveFile } from './driveEntry'
import { toVaultError } from './driveErrors'

const API = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files'
const TEXT_MIME = 'text/markdown'

/**
 * Drive v3 writes (AD-3, AD-9): a text file created in a folder, a file's
 * whole text replaced, or the journal mark put on a file's metadata. Never a
 * folder, never a deletion, never a move.
 */
export function createDriveVaultWriter(auth: AuthSession, fetchFn: typeof fetch = fetch): VaultWriter {
  /** Same rule as the reader's `get`: a failed fetch is `offline`, a 401 forgets the token. */
  async function send(url: string, init: RequestInit): Promise<Response> {
    const token = await auth.getToken()
    let response: Response
    try {
      // An aborted request rejects here too (`init.signal`): it is `offline`, like a network failure.
      response = await fetchFn(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } })
    } catch (error) {
      throw new VaultError('offline', error instanceof Error ? error.message : String(error))
    }
    if (!response.ok) {
      const error = await toVaultError(response)
      if (error.kind === 'auth-expired') auth.invalidate()
      throw error
    }
    return response
  }

  return {
    async createText(folderId, name, text, options) {
      const boundary = `cof-mj-${crypto.randomUUID()}`
      const mark = options?.journalMark ? { appProperties: JOURNAL_MARK } : {}
      const metadata = { name, parents: [folderId], mimeType: TEXT_MIME, ...mark }
      const body = [
        `--${boundary}`,
        'Content-Type: application/json; charset=UTF-8',
        '',
        JSON.stringify(metadata),
        `--${boundary}`,
        `Content-Type: ${TEXT_MIME}; charset=UTF-8`,
        '',
        text,
        `--${boundary}--`,
        '',
      ].join('\r\n')
      const params = new URLSearchParams({
        uploadType: 'multipart',
        supportsAllDrives: 'true',
        fields: FILE_FIELDS,
      })
      const response = await send(`${UPLOAD_API}?${params}`, {
        method: 'POST',
        signal: options?.signal,
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      })
      const file = (await response.json()) as Partial<DriveFile>
      if (!file.id) throw new VaultError('rate-limited', 'création sans identifiant')
      return toVaultEntry({ ...file, id: file.id, name: file.name ?? name })
    },

    async writeText(fileId, text, options) {
      const params = new URLSearchParams({ uploadType: 'media', supportsAllDrives: 'true', fields: 'id' })
      await send(`${UPLOAD_API}/${encodeURIComponent(fileId)}?${params}`, {
        method: 'PATCH',
        headers: { 'Content-Type': `${TEXT_MIME}; charset=UTF-8` },
        body: text,
        signal: options?.signal,
      })
    },

    async markJournal(fileId) {
      // Metadata only: no upload, so the text of the file is never sent nor changed.
      const params = new URLSearchParams({ supportsAllDrives: 'true', fields: 'id' })
      await send(`${API}/${encodeURIComponent(fileId)}?${params}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({ appProperties: JOURNAL_MARK }),
      })
    },
  }
}
