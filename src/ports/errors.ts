/** Typed failures every outside-world implementation reports (conventions: Erreurs). */
export type VaultErrorKind = 'offline' | 'auth-expired' | 'rate-limited' | 'forbidden' | 'not-found'

export class VaultError extends Error {
  readonly kind: VaultErrorKind
  /** Raw message from the remote service, shown to the user as a detail. */
  readonly detail?: string

  constructor(kind: VaultErrorKind, detail?: string) {
    super(detail ? `${kind}: ${detail}` : kind)
    this.name = 'VaultError'
    this.kind = kind
    this.detail = detail
  }
}

export function isVaultError(error: unknown): error is VaultError {
  return error instanceof VaultError
}
