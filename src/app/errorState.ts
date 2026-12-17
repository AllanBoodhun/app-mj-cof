import { isVaultError, type VaultErrorKind } from '../ports'

/** A failure as the screen shows it: its kind, and the raw detail to note. */
export interface ErrorState {
  kind: VaultErrorKind
  detail?: string
}

/**
 * The error state of a failure: a `VaultError` keeps its kind and detail; any
 * other failure gets `fallback` (`forbidden` for the sign-in, `offline` for a
 * sync or a refresh) and its text as the detail.
 */
export function toErrorState(error: unknown, fallback: VaultErrorKind): ErrorState {
  if (isVaultError(error)) return { kind: error.kind, detail: error.detail }
  return { kind: fallback, detail: String(error) }
}

/** The error state of a failure met while reaching the vault or the network: `toErrorState` falling back on `offline`. */
export const offlineState = (error: unknown): ErrorState => toErrorState(error, 'offline')
