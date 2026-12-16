import type { VaultReader } from '../ports'

/** Wraps a reader so that at most `limit` of its calls run at once. */
export function limitReader(reader: VaultReader, limit: number): VaultReader {
  let active = 0
  const waiting: Array<() => void> = []
  const run = async <T>(call: () => Promise<T>): Promise<T> => {
    if (active >= limit) await new Promise<void>((resolve) => waiting.push(resolve))
    active += 1
    try {
      return await call()
    } finally {
      active -= 1
      waiting.shift()?.()
    }
  }
  return {
    listChildren: (id) => run(() => reader.listChildren(id)),
    readText: (id) => run(() => reader.readText(id)),
  }
}
