import type { TabLock } from '../../ports'

/**
 * `TabLock` over the Web Locks API (AD-10). Without `navigator.locks`
 * (old browser, insecure context), the tab leads.
 */
export function createNavigatorTabLock(): TabLock {
  return {
    acquire(name, { onLead, onWait }) {
      const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
      if (!locks) {
        onLead()
        return () => undefined
      }
      let release: () => void = () => undefined
      // Resolved when the tab gives the lock up: the lock is held as long as this promise is pending.
      const held = new Promise<void>((resolve) => {
        release = resolve
      })
      const controller = new AbortController()
      const given = () => controller.signal.aborted
      let leading = false
      const lead = () => {
        if (given()) return undefined
        leading = true
        onLead()
        return held
      }
      // The lock API failing for another reason than our own abort: lead rather than lock Allan out.
      const fallback = () => {
        if (!given() && !leading) lead()
      }
      locks
        .request(name, { ifAvailable: true }, (lock) => {
          if (lock) return lead()
          if (given()) return undefined
          onWait()
          // Rejected by our own abort (the tab gave up waiting), or by the lock API: `fallback` tells them apart.
          locks.request(name, { signal: controller.signal }, lead).catch(fallback)
          return undefined
        })
        // Same: the API failing leads (Allan can play the scene), our own abort does nothing.
        .catch(fallback)
      return () => {
        controller.abort()
        release()
      }
    },
  }
}
