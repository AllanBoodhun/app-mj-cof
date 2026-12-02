import type { LocalState } from '../../ports'

/**
 * Storage shared by the "tabs" of a test, as `localStorage` is: each `tab()`
 * is a `LocalState` told of the changes made by the other tabs only.
 */
export function createMemoryLocalStore() {
  const values = new Map<string, string>()
  const listeners = new Set<{ tab: LocalState; key: string; listener: (value: string | null) => void }>()
  return {
    tab(): LocalState {
      const tab: LocalState = {
        get: (key) => values.get(key) ?? null,
        set(key, value) {
          values.set(key, value)
          for (const entry of listeners) if (entry.tab !== tab && entry.key === key) entry.listener(value)
        },
        subscribe(key, listener) {
          const entry = { tab, key, listener }
          listeners.add(entry)
          return () => void listeners.delete(entry)
        },
      }
      return tab
    },
  }
}

/** A single-tab `LocalState` in memory. */
export const createMemoryLocalState = (): LocalState => createMemoryLocalStore().tab()
