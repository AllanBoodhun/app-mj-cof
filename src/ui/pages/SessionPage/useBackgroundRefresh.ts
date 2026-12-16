import { useEffect, useRef, type Dispatch, type RefObject, type SetStateAction } from 'react'
import { sameContent, type SessionApp, type VaultSnapshot } from '../../../app/session'

/**
 * The preparation of a refresh, with the content already shown when it is the
 * same session with the same text: nothing below it renders again nor re-anchors.
 */
function keptPreparation(shown: VaultSnapshot | null, next: VaultSnapshot): VaultSnapshot['preparation'] {
  const before = shown?.preparation
  const after = next.preparation
  if (!before || !after || before.adventure !== after.adventure || before.sessionNumber !== after.sessionNumber) return after
  return sameContent(before.content, after.content) ? { ...after, content: before.content } : after
}

/** State of the background refresh, shown at the bottom of the outline. */
export interface RefreshStatus {
  /** Time of the last successful refresh, or null before the first one. */
  refreshedAt: Date | null
  /** True once the Google token expired during a refresh: refreshing stops until Allan signs in again. */
  paused: boolean
}

/** Time between two background refreshes while the page is visible (AD-8). */
const POLL_INTERVAL_MS = 30_000

export interface BackgroundRefreshDeps {
  app: SessionApp
  /** Signed in and not paused by an expired token. */
  enabled: boolean
  /** Bumped at each choice of session. */
  choices: RefObject<number>
  /** The snapshot of a refresh, built again from the cache when Allan chose a session meanwhile. */
  afterChoice: (seen: number, next: VaultSnapshot) => Promise<VaultSnapshot>
  setSnapshot: Dispatch<SetStateAction<VaultSnapshot | null>>
  setRefreshedAt: Dispatch<SetStateAction<Date | null>>
  setPaused: Dispatch<SetStateAction<boolean>>
}

export function useBackgroundRefresh({
  app,
  enabled,
  choices,
  afterChoice,
  setSnapshot,
  setRefreshedAt,
  setPaused,
}: BackgroundRefreshDeps) {
  const polling = useRef(false)

  // Background refresh (AD-8): every 30 s while the page is visible, and at once when it
  // shows again or the network returns. It never touches `syncing` nor `syncError`: nothing moves
  // above the reading. Offline and rate-limited rounds are silent; an expired token pauses it.
  useEffect(() => {
    if (!enabled) return
    let active = true
    let timer: ReturnType<typeof setInterval> | undefined

    const poll = async () => {
      const root = app.savedRootFolder()
      if (!active || polling.current || !root || document.visibilityState === 'hidden') return
      polling.current = true
      try {
        const seen = choices.current
        const result = await app.poll(root)
        if (!active) return
        // Each successful refresh replaces the diagnostics: they live behind « Détails » and in the
        // count of the status line, which keeps its height whatever the count.
        if (result.status === 'ok') {
          const next = await afterChoice(seen, result.snapshot)
          if (!active) return
          setSnapshot((current) => ({ ...next, preparation: keptPreparation(current, next) }))
        }
        if (result.status === 'ok' || result.status === 'unchanged') setRefreshedAt(new Date())
        if (result.status === 'error' && result.kind === 'auth-expired') setPaused(true)
      } finally {
        polling.current = false
      }
    }
    const start = () => {
      clearInterval(timer)
      timer = setInterval(() => void poll(), POLL_INTERVAL_MS)
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        clearInterval(timer)
        timer = undefined
        return
      }
      void poll()
      start()
    }
    const onOnline = () => void poll()

    if (document.visibilityState !== 'hidden') start()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('online', onOnline)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('online', onOnline)
    }
  }, [app, enabled, choices, afterChoice, setSnapshot, setRefreshedAt, setPaused])
}
