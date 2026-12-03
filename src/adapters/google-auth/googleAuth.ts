import { VaultError, type AuthSession } from '../../ports'
import { loadGis, type GisClientError, type GisTokenClient, type GisTokenResponse } from './gis'

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive'

/** Considered expired this long before Google's deadline. */
const EXPIRY_MARGIN_MS = 60_000

interface Pending {
  resolve: () => void
  reject: (error: VaultError) => void
}

/**
 * Single token manager (AD-7): GIS token client, scope `drive` only,
 * token kept in memory only (never written to any storage).
 */
export function createGoogleAuth(clientId: string): AuthSession {
  let token: string | null = null
  let expiresAt = 0
  let pending: Pending | null = null

  const settle = (outcome: VaultError | null) => {
    const current = pending
    pending = null
    if (!current) return
    if (outcome) current.reject(outcome)
    else current.resolve()
  }

  const onToken = (response: GisTokenResponse, granted: boolean) => {
    if (response.error || !response.access_token) {
      const detail = [response.error, response.error_description].filter(Boolean).join(' — ')
      settle(new VaultError('forbidden', detail || 'Réponse de Google sans jeton'))
      return
    }
    if (!granted) {
      settle(new VaultError('forbidden', `Accès Drive non accordé (scope reçu : ${response.scope ?? 'aucun'})`))
      return
    }
    token = response.access_token
    expiresAt = Date.now() + Number(response.expires_in ?? 3600) * 1000
    settle(null)
  }

  const onClientError = (error: GisClientError) => {
    // popup_closed / popup_failed_to_open / unknown: the user can simply try again.
    settle(new VaultError('auth-expired', [error.type, error.message].filter(Boolean).join(' — ')))
  }

  let clientPromise: Promise<GisTokenClient> | null = null
  /** Created lazily; a failed load is forgotten so the next call retries. */
  const getClient = (): Promise<GisTokenClient> => {
    clientPromise ??= loadGis().then((oauth2) =>
      oauth2.initTokenClient({
        client_id: clientId,
        scope: DRIVE_SCOPE,
        callback: (response) => onToken(response, oauth2.hasGrantedAllScopes(response, DRIVE_SCOPE)),
        error_callback: onClientError,
      }),
    )
    // The caller still gets the failure through the returned promise; this only forgets it,
    // so that Allan's next click on « Se connecter » loads Google's script again.
    clientPromise.catch(() => {
      clientPromise = null
    })
    return clientPromise
  }
  // Start loading right away so that signIn() opens the popup within the click. A failure here
  // is not Allan's yet: `signIn` loads again and reports it (offline) when he clicks.
  if (clientId) getClient().catch(() => undefined)

  return {
    isSignedIn: () => token !== null && Date.now() < expiresAt - EXPIRY_MARGIN_MS,

    async getToken() {
      if (token && Date.now() < expiresAt - EXPIRY_MARGIN_MS) return token
      token = null
      throw new VaultError('auth-expired')
    },

    async signIn() {
      if (!clientId) {
        throw new VaultError('forbidden', 'VITE_GOOGLE_CLIENT_ID absent de la configuration')
      }
      let client: GisTokenClient
      try {
        client = await getClient()
      } catch (error) {
        throw new VaultError('offline', error instanceof Error ? error.message : String(error))
      }
      settle(new VaultError('auth-expired', 'Demande de connexion remplacée'))
      return new Promise<void>((resolve, reject) => {
        pending = { resolve, reject }
        client.requestAccessToken()
      })
    },

    invalidate() {
      token = null
      expiresAt = 0
    },
  }
}
