// Types `virtual:pwa-register`, imported by `registerAppShell` (tsconfig.node.json leaves vite-env.d.ts out).
/// <reference types="vite-plugin-pwa/vanillajs" />
import { describe, expect, it, vi } from 'vitest'
import { SW_SWITCH_GUARD_KEY as SWITCH_GUARD_KEY } from '../../ports'
import { openWaitingVersion, type ServiceWorkerContainerLike } from './openWaitingVersion'
import { registerAppShell } from './registerAppShell'

vi.mock('virtual:pwa-register', () => ({ registerSW: vi.fn() }))

function fakeStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial))
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  }
}

function fakeContainer(
  options: { waiting?: boolean; switches?: boolean; rejects?: boolean; uncontrolled?: boolean; postThrows?: boolean } = {},
) {
  const listeners = new Set<() => void>()
  const postMessage = vi.fn(() => {
    if (options.postThrows) throw new Error('refused')
    if (options.switches) queueMicrotask(() => listeners.forEach((listener) => listener()))
  })
  const container: ServiceWorkerContainerLike = {
    controller: options.uncontrolled ? null : {},
    getRegistration: () =>
      options.rejects
        ? Promise.reject(new Error('refused'))
        : Promise.resolve({ waiting: options.waiting ? { postMessage } : null }),
    addEventListener: (_type, listener) => void listeners.add(listener),
    removeEventListener: (_type, listener) => void listeners.delete(listener),
  }
  return { container, postMessage, listeners }
}

describe('openWaitingVersion', () => {
  it('hands the control to a waiting version, then reloads once without rendering', async () => {
    const { container, postMessage, listeners } = fakeContainer({ waiting: true, switches: true })
    const storage = fakeStorage()
    const reload = vi.fn()

    await expect(openWaitingVersion({ container, storage, reload })).resolves.toBe('reloading')

    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
    expect(reload).toHaveBeenCalledTimes(1)
    expect(storage.items.get(SWITCH_GUARD_KEY)).toBe('1')
    expect(listeners.size).toBe(0)
  })

  it('back after the reload: clears the guard and renders, without sending anything', async () => {
    const { container, postMessage } = fakeContainer({ waiting: true, switches: true })
    const storage = fakeStorage({ [SWITCH_GUARD_KEY]: '1' })
    const reload = vi.fn()

    await expect(openWaitingVersion({ container, storage, reload })).resolves.toBe('current')

    expect(postMessage).not.toHaveBeenCalled()
    expect(reload).not.toHaveBeenCalled()
    expect(storage.items.has(SWITCH_GUARD_KEY)).toBe(false)
  })

  it('nothing waiting: renders, without sending or reloading', async () => {
    const { container } = fakeContainer()
    const storage = fakeStorage()
    const reload = vi.fn()

    await expect(openWaitingVersion({ container, storage, reload })).resolves.toBe('current')

    expect(reload).not.toHaveBeenCalled()
    expect(storage.items.size).toBe(0)
  })

  it('no service worker, or a registration that rejects: renders', async () => {
    const reload = vi.fn()
    await expect(openWaitingVersion({ container: null, storage: fakeStorage(), reload })).resolves.toBe('current')

    const { container } = fakeContainer({ rejects: true })
    const storage = fakeStorage()
    await expect(openWaitingVersion({ container, storage, reload })).resolves.toBe('current')

    expect(reload).not.toHaveBeenCalled()
    expect(storage.items.size).toBe(0)
  })

  it('a silent switch: after the delay, clears the guard and renders without reloading', async () => {
    vi.useFakeTimers()
    try {
      const { container, postMessage, listeners } = fakeContainer({ waiting: true, switches: false })
      const storage = fakeStorage()
      const reload = vi.fn()

      const opening = openWaitingVersion({ container, storage, reload, timeoutMs: 5000 })
      await vi.advanceTimersByTimeAsync(4999)
      expect(postMessage).toHaveBeenCalledTimes(1)
      expect(storage.items.get(SWITCH_GUARD_KEY)).toBe('1')
      await vi.advanceTimersByTimeAsync(1)

      await expect(opening).resolves.toBe('current')
      expect(reload).not.toHaveBeenCalled()
      expect(storage.items.has(SWITCH_GUARD_KEY)).toBe(false)
      expect(listeners.size).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('openWaitingVersion, failures', () => {
  it('a page no worker controls: renders at once, without guard nor message', async () => {
    const { container, postMessage } = fakeContainer({ waiting: true, switches: true, uncontrolled: true })
    const storage = fakeStorage()
    const reload = vi.fn()

    await expect(openWaitingVersion({ container, storage, reload })).resolves.toBe('current')

    expect(postMessage).not.toHaveBeenCalled()
    expect(reload).not.toHaveBeenCalled()
    expect(storage.items.size).toBe(0)
  })

  it('a message the worker refuses: clears the guard and renders, without reloading', async () => {
    const { container, postMessage, listeners } = fakeContainer({ waiting: true, postThrows: true })
    const storage = fakeStorage()
    const reload = vi.fn()

    await expect(openWaitingVersion({ container, storage, reload })).resolves.toBe('current')

    expect(postMessage).toHaveBeenCalledTimes(1)
    expect(reload).not.toHaveBeenCalled()
    expect(storage.items.has(SWITCH_GUARD_KEY)).toBe(false)
    expect(listeners.size).toBe(0)
  })

  it('no storage, or a storage that throws: renders at once, without message', async () => {
    const reload = vi.fn()
    const absent = fakeContainer({ waiting: true, switches: true })
    await expect(openWaitingVersion({ container: absent.container, storage: null, reload })).resolves.toBe('current')
    expect(absent.postMessage).not.toHaveBeenCalled()

    const throwing = fakeContainer({ waiting: true, switches: true })
    const fail = () => {
      throw new Error('blocked')
    }
    const storage = { getItem: fail, setItem: fail, removeItem: fail }
    await expect(openWaitingVersion({ container: throwing.container, storage, reload })).resolves.toBe('current')
    expect(throwing.postMessage).not.toHaveBeenCalled()

    expect(reload).not.toHaveBeenCalled()
  })
})

describe('registerAppShell', () => {
  it('a switch in another tab: the rendered tab does not reload', () => {
    const register = vi.fn()
    const reload = vi.fn()
    vi.stubGlobal('window', { location: { reload } })
    try {
      registerAppShell(register)

      expect(register).toHaveBeenCalledWith(expect.objectContaining({ immediate: true }))
      const options = register.mock.calls[0][0]
      expect(options.onNeedReload).toBeTypeOf('function')
      options.onNeedReload()
      options.onNeedRefresh()
      expect(reload).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
