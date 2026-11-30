// Minimal typings for Google Identity Services, token model.
// https://developers.google.com/identity/oauth2/web/reference/js-reference

export interface GisTokenResponse {
  access_token?: string
  expires_in?: number | string
  scope?: string
  error?: string
  error_description?: string
}

export interface GisClientError {
  type: string
  message?: string
}

export interface GisTokenClient {
  requestAccessToken(overrides?: { prompt?: string }): void
}

export interface GisOAuth2 {
  initTokenClient(config: {
    client_id: string
    scope: string
    callback: (response: GisTokenResponse) => void
    error_callback?: (error: GisClientError) => void
  }): GisTokenClient
  hasGrantedAllScopes(response: GisTokenResponse, ...scopes: string[]): boolean
}

declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GisOAuth2 } }
  }
}

const GIS_SRC = 'https://accounts.google.com/gsi/client'
let loading: Promise<GisOAuth2> | null = null

/** Loads the GIS script once and resolves with `google.accounts.oauth2`. */
export function loadGis(): Promise<GisOAuth2> {
  loading ??= new Promise<GisOAuth2>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = GIS_SRC
    script.async = true
    script.onload = () => {
      const oauth2 = window.google?.accounts?.oauth2
      if (oauth2) resolve(oauth2)
      else reject(new Error('Google Identity Services chargé mais incomplet'))
    }
    script.onerror = () => {
      loading = null
      reject(new Error(`Impossible de charger ${GIS_SRC}`))
    }
    document.head.appendChild(script)
  })
  return loading
}
