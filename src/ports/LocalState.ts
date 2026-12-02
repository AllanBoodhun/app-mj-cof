/** Small per-device settings (AD-7: vault root folder; AD-10: scene being played). Never holds a token. */
export interface LocalState {
  get(key: string): string | null
  set(key: string, value: string): void
  /**
   * Calls `listener` with the new value each time another tab of the same
   * browser changes `key` (never for this tab's own `set`). Returns the unsubscribe.
   */
  subscribe(key: string, listener: (value: string | null) => void): () => void
}
