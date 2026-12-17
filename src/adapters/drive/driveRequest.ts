import { VaultError, type AuthSession } from '../../ports'
import { refusesPageToken, toVaultError } from './driveErrors'

/**
 * The one way a Drive request goes out (AD-3): a failed fetch (an aborted one
 * included) is `offline`, a 401 forgets the token, any other refusal is its
 * `VaultError`. `refusedToken`: a 400 or 404 means Drive refuses the page
 * token, reported as `not-found` (see `VaultChanges`).
 */
export async function driveRequest(
  auth: AuthSession,
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit = {},
  refusedToken = false,
): Promise<Response> {
  const token = await auth.getToken()
  let response: Response
  try {
    response = await fetchFn(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } })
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
