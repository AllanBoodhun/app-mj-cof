// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { LOCAL_STATE_PREFIX } from '../../ports'
import { createLocalStorageState, createSessionStorageState } from './localStorageState'

const real = window.localStorage

/** Replaces `window.localStorage` by a storage whose `getItem` and `setItem` follow `methods`. */
function stubStorage(methods: Partial<Pick<Storage, 'getItem' | 'setItem'>>) {
  const stub = { getItem: (key: string) => real.getItem(key), setItem: (key: string, value: string) => real.setItem(key, value), ...methods }
  Object.defineProperty(window, 'localStorage', { configurable: true, value: stub })
}

afterEach(() => {
  Object.defineProperty(window, 'localStorage', { configurable: true, value: real })
  real.clear()
  window.sessionStorage.clear()
})

describe('createLocalStorageState', () => {
  it('keeps and reads back a value', () => {
    const state = createLocalStorageState()
    state.set('k', 'v')
    expect(state.get('k')).toBe('v')
  })

  it('Stockage bloqué: a value set this visit reads back, though never stored', () => {
    const refuse = () => {
      throw new Error('SecurityError')
    }
    stubStorage({ getItem: refuse, setItem: refuse })
    const state = createLocalStorageState()
    expect(state.get('k')).toBeNull()
    state.set('k', 'v')
    expect(state.get('k')).toBe('v')
    expect(createLocalStorageState().get('k')).toBeNull()
  })

  it('Stockage plein: the read works, the value set this visit still reads back', () => {
    stubStorage({
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    })
    const state = createLocalStorageState()
    state.set('k', 'v')
    expect(state.get('k')).toBe('v')
  })
})

describe('createSessionStorageState', () => {
  it('keeps a value in the state of the tab, with the shared prefix, apart from the device state', () => {
    const tab = createSessionStorageState()
    tab.set('k', 'tab')
    expect(tab.get('k')).toBe('tab')
    expect(window.sessionStorage.getItem(`${LOCAL_STATE_PREFIX}k`)).toBe('tab')
    expect(createLocalStorageState().get('k')).toBeNull()
    // A reload of the tab reads it back.
    expect(createSessionStorageState().get('k')).toBe('tab')
  })
})
