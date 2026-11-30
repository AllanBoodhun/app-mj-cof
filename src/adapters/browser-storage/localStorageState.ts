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
  }
}
