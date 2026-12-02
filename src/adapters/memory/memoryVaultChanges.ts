import { VaultError, type VaultChange, type VaultChanges } from '../../ports'

/**
 * `VaultChanges` in memory, for tests: tokens are positions in a change log,
 * `push` records changes as Drive would, and `expireTokens` makes every token
 * given so far refused, as Drive does with an old one.
 */
export function createMemoryVaultChanges() {
  let log: VaultChange[] = []
  let base = 0
  const calls = { startPageToken: 0, listChanges: 0 }
  const feed: VaultChanges = {
    async startPageToken() {
      calls.startPageToken += 1
      return String(base + log.length)
    },
    async listChanges(token) {
      calls.listChanges += 1
      const position = Number(token)
      if (!Number.isInteger(position) || position < base || position > base + log.length) {
        throw new VaultError('not-found', `page token ${token}`)
      }
      return { changes: log.slice(position - base).map((change) => ({ ...change })), newToken: String(base + log.length) }
    },
  }
  return {
    ...feed,
    calls,
    push: (...changes: VaultChange[]) => void log.push(...changes),
    expireTokens() {
      base += log.length + 1
      log = []
    },
  }
}

/** A change feed that never reports anything, for tests that do not poll. */
export const noVaultChanges = (): VaultChanges => ({
  startPageToken: async () => '0',
  listChanges: async () => ({ changes: [], newToken: '0' }),
})
