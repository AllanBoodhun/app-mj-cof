import type { TabLock, TabLockHandlers } from '../../ports'

/** `TabLock` shared by the "tabs" of a test: the first request leads, the next waits its turn. */
export function createMemoryTabLock(): TabLock {
  const queues = new Map<string, TabLockHandlers[]>()
  return {
    acquire(name, handlers) {
      const queue = queues.get(name) ?? []
      queues.set(name, queue)
      queue.push(handlers)
      if (queue.length === 1) handlers.onLead()
      else handlers.onWait()
      return () => {
        const index = queue.indexOf(handlers)
        if (index < 0) return
        queue.splice(index, 1)
        if (index === 0) queue[0]?.onLead()
      }
    },
  }
}
