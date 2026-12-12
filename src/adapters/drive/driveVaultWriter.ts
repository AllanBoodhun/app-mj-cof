import { VaultError, type AuthSession, type VaultEntry, type VaultWriter } from '../../ports'
import { toVaultError } from './driveErrors'

const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files'
const TEXT_MIME = 'text/markdown'
const FOLDER_MIME = 'application/vnd.google-apps.folder'

/**
 * Drive v3 writes (AD-3, AD-9): a text file created in a folder, or a file's
 * whole text replaced. Never a folder, never a deletion, never a move.
 */
export function createDriveVaultWriter(auth: AuthSession, fetchFn: typeof fetch = fetch): VaultWriter {
  /** Same rule as the reader's `get`: a failed fetch is `offline`, a 401 forgets the token. */
  async function send(url: string, init: RequestInit): Promise<Response> {
    const token = await auth.getToken()
    let response: Response
    try {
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
    async createText(folderId, name, text) {
      const boundary = `cof-mj-${crypto.randomUUID()}`
      const metadata = { name, parents: [folderId], mimeType: TEXT_MIME }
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
        fields: 'id,name,mimeType,md5Checksum',
      })
      const response = await send(`${UPLOAD_API}?${params}`, {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      })
      const file = (await response.json()) as { id?: string; name?: string; mimeType?: string; md5Checksum?: string }
      if (!file.id) throw new VaultError('rate-limited', 'création sans identifiant')
      const entry: VaultEntry = { id: file.id, name: file.name ?? name, isFolder: file.mimeType === FOLDER_MIME }
      if (file.md5Checksum) entry.checksum = file.md5Checksum
      return entry
    },

    async writeText(fileId, text) {
      const params = new URLSearchParams({ uploadType: 'media', supportsAllDrives: 'true', fields: 'id' })
      await send(`${UPLOAD_API}/${encodeURIComponent(fileId)}?${params}`, {
        method: 'PATCH',
        headers: { 'Content-Type': `${TEXT_MIME}; charset=UTF-8` },
        body: text,
      })
    },
  }
}
