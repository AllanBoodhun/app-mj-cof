/**
 * Every name the application keeps on the device (AD-7, AD-8, AD-10), in one
 * place: the adapters take their database and prefixes here, `app/` its keys.
 * Each value is read back by the previous versions' data: never change one.
 *
 * Two root folders are kept, on purpose:
 * - the chosen one (`CHOSEN_ROOT_FOLDER`, in `LocalState`), written as soon as
 *   Allan submits a folder, even if the sync then fails;
 * - the cache's one (`FileCache.getRootId`, under `CACHE_ROOT_ID_KEY`), written
 *   only once a sync of that folder succeeded: the files on the device come from it.
 * After a failed sync towards a new folder they differ: the form shows the
 * chosen folder, the reading still shows the cache's.
 */

/** Format version of the cache (AD-8): changing what its stores hold increments it, and older databases are purged. */
export const CACHE_FORMAT_VERSION = 2
/** Start of the name of every cache database, followed by its format version. */
export const CACHE_DATABASE_PREFIX = 'cof-mj-v'
/** IndexedDB database of the current cache format, e.g. `cof-mj-v2`. */
export const CACHE_DATABASE_NAME = `${CACHE_DATABASE_PREFIX}${CACHE_FORMAT_VERSION}`
/** Key, in the cache's `meta` store, of the root folder the cached files come from (`FileCache.getRootId`). */
export const CACHE_ROOT_ID_KEY = 'rootId'
/** Prefix, in the cache's `meta` store, of the keys given to `FileCache.getMeta` / `setMeta`, so that none meets `rootId`. */
export const CACHE_META_PREFIX = 'x:'

/** Prefix of every `LocalState` key in `localStorage`, shared with nothing else of the origin. */
export const LOCAL_STATE_PREFIX = 'cof-mj:'
/**
 * `LocalState` key of the root folder Allan chose, kept even when the sync fails. Differs from
 * the cache's root folder (`FileCache.getRootId`) after a failed sync towards a new folder.
 */
export const CHOSEN_ROOT_FOLDER = 'vault-root'
/** `LocalState` key of the adventure Allan chose (story 3.10), kept only once a sync towards it succeeded. */
export const CHOSEN_ADVENTURE = 'adventure'
/** `LocalState` key of the current session of an adventure (AD-10), holding its integer `NN`. */
export const currentSessionKey = (adventure: string) => `current-session:${adventure}`
/** `LocalState` key of the scene being played, per session (adventure, `NN`) (AD-10). */
export const playingSceneKey = (adventure: string, sessionNumber: number) => `playing-scene:${adventure}:${sessionNumber}`

/**
 * Key, in the state of a tab (`sessionStorage`, same prefix as `LocalState`), of the screen
 * the tab shows: `home` or `session` (story 3.8). Survives a reload, not a new tab.
 */
export const TAB_SCREEN_KEY = 'tab-screen'

/**
 * `LocalState` key of the last write of the outbox aborted by its deadline (ms), whatever its
 * session: that write may still reach Drive late, so every note read back waits (C5).
 */
export const NOTE_SEND_ABANDONED = 'note-send-abandoned'

/**
 * `LocalState` key of the browser's answer to the request to keep the outbox (AD-9):
 * `granted`, `refused` or `unsupported`, read again at start-up without asking again.
 */
export const NOTE_STORAGE_ANSWER = 'note-storage-answer'

/** `sessionStorage` key of the guard that limits the switch to a waiting version to one reload per opening (AD-8). */
export const SW_SWITCH_GUARD_KEY = 'cof-mj:sw-switch'

/** Name of the lock shared by the tabs of the browser: its holder leads the session (AD-10). */
export const LEAD_LOCK = 'cof-mj:lead'

/** `FileCache` meta key holding the last successful sync's diagnostics, as JSON. */
export const SYNC_DIAGNOSTICS_KEY = 'sync-diagnostics'
/**
 * `FileCache` meta key holding the IDs of the folders the last successful sync
 * listed (root, `Aventures/`, every adventure folder, every folder walked), as
 * JSON: a Drive change inside one of them may alter the scope.
 */
export const SCOPE_FOLDERS_KEY = 'scope-folders'
/**
 * `FileCache` meta key holding, as JSON `{ names, missing }`, the adventures the last
 * successful sync found (by alphabetical order) and the wanted one it did not find (story 3.10).
 */
export const ADVENTURES_KEY = 'adventures'
/**
 * `FileCache` meta key holding, as JSON `{ path: id }`, the Drive ID of every session folder
 * (`Aventures/<aventure>/Séances/<séance>`, NFC) the last successful sync walked: a note
 * fixes its session folder's ID when taken, without a Drive call (AD-9, R13).
 */
export const SESSION_FOLDERS_KEY = 'session-folders'
/** `FileCache` meta key holding the Drive page token the next refresh lists changes from. */
export const CHANGES_TOKEN_KEY = 'changes-token'

/**
 * IndexedDB database of the note outbox (AD-9, C5). Outside the cache's `cof-mj-v<N>`
 * names on purpose: no purge of an older cache format ever reaches it.
 */
export const NOTE_OUTBOX_DATABASE = 'cof-mj-notes'
