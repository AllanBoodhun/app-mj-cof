import { afterEach, describe, expect, it, vi } from 'vitest'
import { createNavigatorTabLock } from './navigatorTabLock'

type Callback = (lock: object | null) => unknown

/** A one-lock stand-in for `navigator.locks`: grants in order, honours `ifAvailable` and `signal`. */
function fakeLocks() {
  let holder: Promise<unknown> | null = null
  const waiting: Array<() => void> = []
  const grant = (callback: Callback) =>
    new Promise((resolve) => {
      holder = Promise.resolve(callback({})).finally(() => {
        holder = null
        waiting.shift()?.()
      })
      void holder.then(resolve)
    })
  return {
    request(_name: string, options: { ifAvailable?: boolean; signal?: AbortSignal }, callback: Callback) {
      if (!holder) return grant(callback)
      if (options.ifAvailable) return Promise.resolve(callback(null))
      return new Promise((resolve, reject) => {
        options.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        waiting.push(() => void grant(callback).then(resolve))
      })
    },
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('createNavigatorTabLock', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('leads without navigator.locks', () => {
    vi.stubGlobal('navigator', {})
    const onLead = vi.fn()
    createNavigatorTabLock().acquire('lead', { onLead, onWait: vi.fn() })
    expect(onLead).toHaveBeenCalledOnce()
  })

  it('first tab leads, second waits then takes over when the first gives up', async () => {
    vi.stubGlobal('navigator', { locks: fakeLocks() })
    const lock = createNavigatorTabLock()
    const first = { onLead: vi.fn(), onWait: vi.fn() }
    const second = { onLead: vi.fn(), onWait: vi.fn() }
    const releaseFirst = lock.acquire('lead', first)
    await flush()
    lock.acquire('lead', second)
    await flush()
    expect(first.onLead).toHaveBeenCalledOnce()
    expect(second.onWait).toHaveBeenCalledOnce()
    expect(second.onLead).not.toHaveBeenCalled()

    releaseFirst()
    await flush()
    expect(second.onLead).toHaveBeenCalledOnce()
    expect(first.onWait).not.toHaveBeenCalled()
  })
})
