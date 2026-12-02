import { VaultError, type AuthSession, type VaultEntry, type VaultReader } from '../../ports'

const API = 'https://www.googleapis.com/drive/v3/files'
const FOLDER_MIME = 'application/vnd.google-apps.folder'
const QUOTA_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded', 'quotaExceeded', 'dailyLimitExceeded'])

interface DriveErrorBody {
  error?: { message?: string; errors?: Array<{ reason?: string }> }
}

/** Maps a failed Drive response to a typed error (AD-7). */
export async function toVaultError(response: Response): Promise<VaultError> {
  let body: DriveErrorBody = {}
  try {
    body = (await response.json()) as DriveErrorBody
  } catch {
    // Non-JSON error body: keep the status only.
  }
  const detail = body.error?.message ?? `HTTP ${response.status}`
  const reasons = body.error?.errors?.map((e) => e.reason ?? '') ?? []
  switch (response.status) {
    case 401:
      return new VaultError('auth-expired', detail)
    case 403:
      return new VaultError(reasons.some((r) => QUOTA_REASONS.has(r)) ? 'rate-limited' : 'forbidden', detail)
    case 404:
      return new VaultError('not-found', detail)
    case 429:
      return new VaultError('rate-limited', detail)
    default:
      // Drive answered: a server error is transient, any other refusal is a refusal.
      return new VaultError(response.status >= 500 ? 'rate-limited' : 'forbidden', detail)
  }
}

/** Read-only Drive v3 access (R1): only GET requests are ever sent. */
export function createDriveVaultReader(auth: AuthSession, fetchFn: typeof fetch = fetch): VaultReader {
  async function get(url: string): Promise<Response> {
    const token = await auth.getToken()
    let response: Response
    try {
      response = await fetchFn(url, { headers: { Authorization: `Bearer ${token}` } })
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
  }
}
