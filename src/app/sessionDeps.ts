import type { AuthSession, FileCache, LocalState, NoteOutbox, TabLock, VaultChanges, VaultReader, VaultWriter } from '../ports'

export interface SessionAppDeps {
  auth: AuthSession
  /** The vault and its change feed (AD-1: both through the vault reader port). */
  vault: VaultReader & VaultChanges
  cache: FileCache
  state: LocalState
  /** Lock that lets one tab lead the session (AD-10). */
  lock: TabLock
  /** Writes the session journal (AD-9); without it, no note is ever written. */
  writer?: VaultWriter
  /** Notes waiting on the device for their journal (AD-9, C5), shared by every tab and reload. */
  outbox: NoteOutbox
  /** Network status as the browser sees it; assumed online when absent. */
  isOnline?: () => boolean
  /**
   * State of this tab only (`sessionStorage`): it survives a reload, not a new tab. Says which
   * screen the tab shows (story 3.8); without it, the application opens on the session screen.
   */
  tab?: LocalState
}
