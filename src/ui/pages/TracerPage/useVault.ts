import { useCallback, useEffect, useRef, useState } from 'react'
import type { SignInResult, SyncState, Tracer, VaultSnapshot } from '../../../app/tracer'

export type SignInError = Extract<SignInResult, { status: 'error' }>
export type SyncError = Extract<SyncState, { status: 'error' }>

/** Time between two background refreshes while the page is visible (AD-8, lot 10). */
export const POLL_INTERVAL_MS = 30_000

/** State of the background refresh, shown at the bottom of the outline (lot 10). */
export interface RefreshStatus {
  /** Time of the last successful refresh, or null before the first one. */
  refreshedAt: Date | null
  /** True once the Google token expired during a refresh: refreshing stops until Allan signs in again. */
  paused: boolean
}

/** Page state: the cache is shown first, then Drive is synced once signed in, then refreshed in the background (AD-8). */
export function useVault(tracer: Tracer) {
  const [snapshot, setSnapshot] = useState<VaultSnapshot | null>(null)
  const [signedIn, setSignedIn] = useState(tracer.isSignedIn())
  const [signingIn, setSigningIn] = useState(false)
  const [signInError, setSignInError] = useState<SignInError | null>(null)
  const [folder, setFolder] = useState(tracer.savedRootFolder)
  const [syncing, setSyncing] = useState(false)
  const [synced, setSynced] = useState(false)
  const [syncError, setSyncError] = useState<SyncError | null>(null)
  const [browserOnline, setBrowserOnline] = useState(tracer.isOnline)
  const [refreshedAt, setRefreshedAt] = useState<Date | null>(null)
  const [paused, setPaused] = useState(false)
  const polling = useRef(false)
  /** Bumped at each choice of session: a sync or refresh started before it shows the chosen session. */
  const choices = useRef(0)

  /** The snapshot of a sync or refresh, built again from the cache when Allan chose a session meanwhile. */
  const afterChoice = useCallback(
    async (seen: number, next: VaultSnapshot): Promise<VaultSnapshot> =>
      seen === choices.current ? next : { ...(await tracer.loadFromCache()), diagnostics: next.diagnostics },
    [tracer],
  )

  // Re-render when the network drops or returns; the background refresh below also listens to `online`.
  useEffect(() => {
    const update = () => {
      const online = tracer.isOnline()
      setBrowserOnline(online)
      // A past offline failure no longer describes the network once it is back.
      if (online) setSyncError((error) => (error?.kind === 'offline' ? null : error))
    }
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [tracer])

  const sync = async (ref: string) => {
    setSyncing(true)
    const seen = choices.current
    const result = await tracer.sync(ref)
    setSnapshot(await afterChoice(seen, result.snapshot))
    setSyncError(result.status === 'error' ? result : null)
    if (result.status === 'error' && result.kind === 'auth-expired') setSignedIn(false)
    setSynced(result.status === 'ok')
    if (result.status === 'ok') setRefreshedAt(new Date())
    setSyncing(false)
  }

  // Background refresh (AD-8, lot 10): every 30 s while the page is visible, and at once when it
  // shows again or the network returns. It never touches `syncing` nor `syncError`: nothing moves
  // above the reading. Offline and rate-limited rounds are silent; an expired token pauses it.
  useEffect(() => {
    if (!signedIn || paused) return
    let active = true
    let timer: ReturnType<typeof setInterval> | undefined

    const poll = async () => {
      const root = tracer.savedRootFolder()
      if (!active || polling.current || !root || document.visibilityState === 'hidden') return
      polling.current = true
      try {
        const seen = choices.current
        const result = await tracer.poll(root)
        if (!active) return
        // The diagnostics listed above the reading stay as they were until the next sync Allan asks for:
        // a background refresh never changes the height of the reading header.
        if (result.status === 'ok') {
          const next = await afterChoice(seen, result.snapshot)
          if (!active) return
          setSnapshot((current) => ({ ...next, diagnostics: current?.diagnostics ?? next.diagnostics }))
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
  }, [tracer, signedIn, paused, afterChoice])

  useEffect(() => {
    let active = true
    // Never waits for Drive nor Google: the cache alone decides the first screen.
    void tracer.loadFromCache().then((cached) => {
      if (!active) return
      setSnapshot((current) => current ?? cached)
      const saved = tracer.savedRootFolder()
      if (tracer.isSignedIn() && saved) void sync(saved)
    })
    return () => {
      active = false
    }
    // Runs once per tracer; `sync` only uses the tracer.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [tracer])

  /** Opens another session from the cache alone, without Drive (lot 6); the diagnostics stay as they are. */
  const chooseSession = useCallback(
    async (number: number) => {
      choices.current += 1
      const next = await tracer.chooseSession(number)
      setSnapshot((current) => ({ ...next, diagnostics: current?.diagnostics ?? next.diagnostics }))
    },
    [tracer],
  )

  const signIn = async () => {
    setSigningIn(true)
    const outcome = await tracer.signIn()
    setSigningIn(false)
    if (outcome.status === 'error') {
      setSignInError(outcome)
      setSignedIn(false)
      return
    }
    setSignInError(null)
    setSignedIn(true)
    setPaused(false)
    if (folder.trim()) await sync(folder)
  }

  return {
    snapshot,
    signedIn,
    signingIn,
    signInError,
    folder,
    setFolder,
    syncing,
    synced,
    syncError,
    refresh: { refreshedAt, paused } satisfies RefreshStatus,
    online: browserOnline && syncError?.kind !== 'offline',
    signIn,
    sync: () => sync(folder),
    chooseSession,
  }
}
