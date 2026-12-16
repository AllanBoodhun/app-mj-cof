// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { createLocalStorageState } from './localStorageState'

const real = window.localStorage

/** Replaces `window.localStorage` by a storage whose `getItem` and `setItem` follow `methods`. */
function stubStorage(methods: Partial<Pick<Storage, 'getItem' | 'setItem'>>) {
  const stub = { getItem: (key: string) => real.getItem(key), setItem: (key: string, value: string) => real.setItem(key, value), ...methods }
  Object.defineProperty(window, 'localStorage', { configurable: true, value: stub })
}

afterEach(() => {
  Object.defineProperty(window, 'localStorage', { configurable: true, value: real })
  real.clear()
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
