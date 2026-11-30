/** Small per-device settings (AD-7: vault root folder). Never holds a token. */
export interface LocalState {
  get(key: string): string | null
  set(key: string, value: string): void
}
