import { SW_SWITCH_GUARD_KEY } from '../../ports'

/** The slice of `ServiceWorkerContainer` the switch needs. */
export interface ServiceWorkerContainerLike {
  readonly controller: unknown
  getRegistration(): Promise<{ waiting: { postMessage(message: unknown): void } | null } | undefined>
  addEventListener(type: 'controllerchange', listener: () => void): void
  removeEventListener(type: 'controllerchange', listener: () => void): void
}

/** The slice of `Storage` the guard needs. */
export interface GuardStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** Injectable dependencies; `null` means absent (left out, the browser's own is used). */
export interface OpenWaitingVersionDeps {
  container?: ServiceWorkerContainerLike | null
  storage?: GuardStorage | null
  reload?: () => void
  timeoutMs?: number
}

/**
 * Before the first render, hands the control to a version that is downloaded and waiting (AD-8),
 * then reloads the page once. Returns `'reloading'` when the page is about to reload (do not render),
 * `'current'` otherwise. Never throws: any failure opens the current version.
 */
export async function openWaitingVersion(deps: OpenWaitingVersionDeps = {}): Promise<'reloading' | 'current'> {
  const container = deps.container === undefined ? defaultContainer() : deps.container
  const storage = deps.storage === undefined ? defaultStorage() : deps.storage
  const reload = deps.reload ?? (() => window.location.reload())
  const timeoutMs = deps.timeoutMs ?? 5000
  // Without a guard there could be a reload loop: no switch at all.
  if (!container || !storage) return 'current'
  // A page no worker controls (hard reload) never sees `controllerchange`: nothing to wait for.
  if (!container.controller) return 'current'
  const clearGuard = () => {
    try {
      storage.removeItem(SW_SWITCH_GUARD_KEY)
    } catch {
      // Nothing more to do: the guard only exists for this tab's session.
    }
  }
  try {
    // The guard is read once, then cleared: a version still waiting is retried at the next opening.
    const guarded = storage.getItem(SW_SWITCH_GUARD_KEY) !== null
    storage.removeItem(SW_SWITCH_GUARD_KEY)
    if (guarded) return 'current'
    const registration = await container.getRegistration()
    const waiting = registration?.waiting
    if (!waiting) return 'current'
    storage.setItem(SW_SWITCH_GUARD_KEY, '1')
    const switched = await new Promise<boolean>((resolve, reject) => {
      const stop = () => {
        clearTimeout(timer)
        container.removeEventListener('controllerchange', onChange)
      }
      const onChange = () => {
        stop()
        resolve(true)
      }
      const timer = setTimeout(() => {
        stop()
        resolve(false)
      }, timeoutMs)
      container.addEventListener('controllerchange', onChange)
      try {
        waiting.postMessage({ type: 'SKIP_WAITING' })
      } catch (error) {
        stop()
        reject(error)
      }
    })
    if (!switched) {
      clearGuard()
      return 'current'
    }
    reload()
    return 'reloading'
  } catch {
    clearGuard()
    return 'current'
  }
}

function defaultContainer(): ServiceWorkerContainerLike | null {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? navigator.serviceWorker : null
}

function defaultStorage(): GuardStorage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    // Storage blocked by the browser: no guard, so no switch either.
    return null
  }
}
