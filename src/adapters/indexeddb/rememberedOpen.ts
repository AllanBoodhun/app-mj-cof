/**
 * Opens once and remembers the result: `open` runs on the first call, the
 * next ones share its promise. The caller still gets a failure through the
 * returned promise; this only forgets it, so that the next call tries to open
 * again instead of failing forever.
 */
export function rememberedOpen<T>(open: () => Promise<T>): () => Promise<T> {
  let promise: Promise<T> | null = null
  return () => {
    promise ??= open()
    const current = promise
    current.catch(() => {
      if (promise === current) promise = null
    })
    return current
  }
}
