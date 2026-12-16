import { LOCAL_STATE_PREFIX, type LocalState } from '../../ports'

/** Minimal LocalState over localStorage; failures (private mode, quota) are ignored. */
export function createLocalStorageState(): LocalState {
  /** Values written this visit while the storage refused them. */
  const unsaved = new Map<string, string>()
  return {
    get(key) {
      try {
        return window.localStorage.getItem(LOCAL_STATE_PREFIX + key) ?? unsaved.get(key) ?? null
      } catch {
        // Storage blocked (private mode, site data refused): Allan sees the app as on a first visit,
        // with an empty folder field, the proposed session and no scene played, then what he set since.
        return unsaved.get(key) ?? null
      }
    },
    set(key, value) {
      try {
        window.localStorage.setItem(LOCAL_STATE_PREFIX + key, value)
        unsaved.delete(key)
      } catch {
        // Storage blocked or full: not persisted on this device, only kept in memory. Allan sees no
        // difference during this visit; after a reload, the folder, the session or the scene must be given again.
        unsaved.set(key, value)
      }
    },
    subscribe(key, listener) {
      // The `storage` event only fires in the other tabs of the same origin;
      // a null key means the whole storage was cleared, i.e. every key changed.
      const onStorage = (event: StorageEvent) => {
        if (event.storageArea !== window.localStorage) return
        if (event.key === LOCAL_STATE_PREFIX + key) listener(event.newValue)
        else if (event.key === null) listener(null)
      }
      window.addEventListener('storage', onStorage)
      return () => window.removeEventListener('storage', onStorage)
    },
  }
}
