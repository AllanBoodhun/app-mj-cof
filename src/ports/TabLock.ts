/** Callbacks of a request to lead the session (AD-10: one tab leads, the others read). */
export interface TabLockHandlers {
  /** This tab now leads: called at most once per request. */
  onLead(): void
  /** Another tab leads: called at most once, before `onLead` if this tab takes over later. */
  onWait(): void
}

/**
 * Exclusive lock shared by the tabs of a browser (AD-1: `navigator.locks`
 * behind an adapter). A tab that cannot know (no lock API) leads.
 */
export interface TabLock {
  /** Asks to hold `name`; returns a function that gives the lock up, or the request if still waiting. */
  acquire(name: string, handlers: TabLockHandlers): () => void
}
