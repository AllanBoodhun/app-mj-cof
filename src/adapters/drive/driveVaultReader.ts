import { VaultError, type AuthSession, type VaultChange, type VaultChanges, type VaultEntry, type VaultReader } from '../../ports'
import { refusesPageToken, toVaultError } from './driveErrors'

const API = 'https://www.googleapis.com/drive/v3/files'
const CHANGES_API = 'https://www.googleapis.com/drive/v3/changes'
const FOLDER_MIME = 'application/vnd.google-apps.folder'

/** Read-only Drive v3 access (R1): only GET requests are ever sent. */
export function createDriveVaultReader(auth: AuthSession, fetchFn: typeof fetch = fetch): VaultReader & VaultChanges {
  /** `refusedToken`: a 400 or 404 means Drive refuses the page token, reported as `not-found` (see `VaultChanges`). */
  async function get(url: string, refusedToken = false): Promise<Response> {
    const token = await auth.getToken()
    let response: Response
    try {
      response = await fetchFn(url, { headers: { Authorization: `Bearer ${token}` } })
    } catch (error) {
      throw new VaultError('offline', error instanceof Error ? error.message : String(error))
    }
    if (!response.ok) {
      const refused = refusedToken && (await refusesPageToken(response.clone()))
      const error = await toVaultError(response)
      if (refused) throw new VaultError('not-found', error.detail)
      if (error.kind === 'auth-expired') auth.invalidate()
      throw error
    }
    return response
  }

  return {
    async listChildren(folderId) {
      const entries: VaultEntry[] = []
      let pageToken: string | undefined
      do {
        const params = new URLSearchParams({
          q: `'${folderId.replace(/[\\']/g, '\\$&')}' in parents and trashed=false`,
          fields: 'nextPageToken,files(id,name,mimeType,md5Checksum)',
          pageSize: '1000',
          supportsAllDrives: 'true',
          includeItemsFromAllDrives: 'true',
        })
        if (pageToken) params.set('pageToken', pageToken)
        const data = (await (await get(`${API}?${params}`)).json()) as {
          nextPageToken?: string
          files?: Array<{ id: string; name: string; mimeType: string; md5Checksum?: string }>
        }
        for (const file of data.files ?? []) {
          const entry: VaultEntry = { id: file.id, name: file.name, isFolder: file.mimeType === FOLDER_MIME }
          if (file.md5Checksum) entry.checksum = file.md5Checksum
          entries.push(entry)
        }
        pageToken = data.nextPageToken
      } while (pageToken)
      return entries
    },

    async readText(fileId) {
      const response = await get(`${API}/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`)
      return response.text()
    },

    async startPageToken() {
      const params = new URLSearchParams({ supportsAllDrives: 'true', fields: 'startPageToken' })
      const data = (await (await get(`${CHANGES_API}/startPageToken?${params}`)).json()) as { startPageToken?: string }
      if (!data.startPageToken) throw new VaultError('rate-limited', 'startPageToken manquant')
      return data.startPageToken
    },

    async listChanges(token) {
      const changes: VaultChange[] = []
      let pageToken = token
      for (;;) {
        const params = new URLSearchParams({
          pageToken,
          includeRemoved: 'true',
          fields: 'nextPageToken,newStartPageToken,changes(fileId,removed,file(parents,trashed))',
          pageSize: '1000',
          spaces: 'drive',
          supportsAllDrives: 'true',
          includeItemsFromAllDrives: 'true',
        })
        const data = (await (await get(`${CHANGES_API}?${params}`, true)).json()) as {
          nextPageToken?: string
          newStartPageToken?: string
          changes?: Array<{ fileId?: string; removed?: boolean; file?: { parents?: string[]; trashed?: boolean } }>
        }
        for (const change of data.changes ?? []) {
          // Shared drive changes carry no file: they never touch the vault's files.
          if (!change.fileId) continue
          const entry: VaultChange = { fileId: change.fileId, removed: Boolean(change.removed || change.file?.trashed) }
          if (change.file?.parents) entry.parents = change.file.parents
          changes.push(entry)
        }
        if (data.newStartPageToken) return { changes, newToken: data.newStartPageToken }
        if (!data.nextPageToken) throw new VaultError('rate-limited', 'changes.list sans jeton suivant')
        pageToken = data.nextPageToken
      }
    },
  }
}
