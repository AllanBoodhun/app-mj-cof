/** Google session (AD-7). Failures are thrown as `VaultError`. */
export interface AuthSession {
  /** A valid access token, or `VaultError('auth-expired')`. */
  getToken(): Promise<string>
  /** Interactive sign-in; must be called from a user gesture. */
  signIn(): Promise<void>
  isSignedIn(): boolean
  /** Forgets the in-memory token (e.g. after a 401). */
  invalidate(): void
}
