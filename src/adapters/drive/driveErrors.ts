import { VaultError } from '../../ports'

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
    // Non-JSON error body (a proxy's HTML page, an empty body): keep the status only.
    // Allan sees the message of the error kind, with « HTTP <status> » as its detail.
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

/**
 * Whether a failed `changes.list` response refuses its page token: a 404 or
 * 410, or a 400 whose error names the `pageToken` parameter. Any other 400
 * (bad parameter, rejected `fields`) keeps the mapping of `toVaultError`.
 */
export async function refusesPageToken(response: Response): Promise<boolean> {
  if (response.status === 404 || response.status === 410) return true
  if (response.status !== 400) return false
  try {
    const body = (await response.json()) as { error?: { errors?: Array<{ location?: string }> } }
    return body.error?.errors?.some((e) => e.location === 'pageToken') ?? false
  } catch {
    // Non-JSON 400 body: not a refused token, so the error keeps the mapping of `toVaultError`
    // and Allan sees it as such, instead of a silent full sync.
    return false
  }
}
