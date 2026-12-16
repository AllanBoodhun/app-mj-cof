import type { ErrorState } from './errorState'
import type { VaultSnapshot } from './snapshot'

/** Result of a sync: the snapshot is always there, rebuilt from the cache even after a failure. */
export type SyncState = { status: 'ok'; snapshot: VaultSnapshot } | ({ status: 'error'; snapshot: VaultSnapshot } & ErrorState)

/**
 * Result of a background refresh. `unchanged`: nothing on screen to rebuild,
 * or the fixed session is missing for the first time in a row (the screen keeps it);
 * `ok`: files were read again or removed, or the sync diagnostics changed;
 * `busy`: a sync or another refresh was already running, nothing was asked of
 * Drive. No snapshot on an error: the screen keeps what it shows.
 */
export type PollState =
  | { status: 'unchanged' }
  | { status: 'busy' }
  | { status: 'ok'; snapshot: VaultSnapshot }
  | ({ status: 'error' } & ErrorState)
