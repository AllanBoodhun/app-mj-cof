/** Tasks that never overlap: each waits for the one running, even when it failed. */
export function createExclusiveQueue() {
  let running: Promise<unknown> = Promise.resolve()
  let pending = 0
  function exclusive<T>(task: () => Promise<T>): Promise<T> {
    pending += 1
    const next = running.then(task).finally(() => {
      pending -= 1
    })
    // Only the queue forgets the failure, so that the next task still runs; its caller gets it from `next`.
    running = next.catch(() => undefined)
    return next
  }
  return {
    exclusive,
    /** True while a task runs or waits. */
    busy: () => pending > 0,
  }
}
