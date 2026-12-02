import type { LocalState } from '../../ports'

const PREFIX = 'cof-mj:'

/** Minimal LocalState over localStorage; failures (private mode, quota) are ignored. */
export function createLocalStorageState(): LocalState {
  return {
    get(key) {
      try {
        return window.localStorage.getItem(PREFIX + key)
      } catch {
        return null
      }
    },
    set(key, value) {
      try {
        window.localStorage.setItem(PREFIX + key, value)
      } catch {
        // Not persisted on this device; the field still works for this visit.
      }
    },
    subscribe(key, listener) {
      // The `storage` event only fires in the other tabs of the same origin;
      // a null key means the whole storage was cleared, i.e. every key changed.
      const onStorage = (event: StorageEvent) => {
        if (event.storageArea !== window.localStorage) return
        if (event.key === PREFIX + key) listener(event.newValue)
        else if (event.key === null) listener(null)
      }
      window.addEventListener('storage', onStorage)
      return () => window.removeEventListener('storage', onStorage)
    },
  }
}
