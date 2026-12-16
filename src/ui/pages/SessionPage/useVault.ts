import { useCallback, useEffect, useRef, useState } from 'react'
import type { SessionApp, SignInResult, SyncState, VaultSnapshot } from '../../../app/session'
import { useBackgroundRefresh } from './useBackgroundRefresh'

export type SignInError = Extract<SignInResult, { status: 'error' }>
export type SyncError = Extract<SyncState, { status: 'error' }>

/** State of the background refresh, shown at the bottom of the outline. */
export interface RefreshStatus {
  /** Time of the last successful refresh, or null before the first one. */
  refreshedAt: Date | null
  /** True once the Google token expired during a refresh: refreshing stops until Allan signs in again. */
  paused: boolean
}

/** Page state: the cache is shown first, then Drive is synced once signed in, then refreshed in the background (AD-8). */
export function useVault(app: SessionApp) {
  const [snapshot, setSnapshot] = useState<VaultSnapshot | null>(null)
  const [signedIn, setSignedIn] = useState(app.isSignedIn())
  const [signingIn, setSigningIn] = useState(false)
  const [signInError, setSignInError] = useState<SignInError | null>(null)
  const [folder, setFolder] = useState(app.savedRootFolder)
  const [syncing, setSyncing] = useState(false)
  const [synced, setSynced] = useState(false)
  const [syncError, setSyncError] = useState<SyncError | null>(null)
  const [browserOnline, setBrowserOnline] = useState(app.isOnline)
  const [refreshedAt, setRefreshedAt] = useState<Date | null>(null)
  const [paused, setPaused] = useState(false)
  /** Bumped at each choice of session: a sync or refresh started before it shows the chosen session. */
  const choices = useRef(0)

  /** The snapshot of a sync or refresh, built again from the cache when Allan chose a session meanwhile. */
  const afterChoice = useCallback(
    async (seen: number, next: VaultSnapshot): Promise<VaultSnapshot> =>
      seen === choices.current ? next : { ...(await app.loadFromCache()), diagnostics: next.diagnostics },
    [app],
  )

  // Re-render when the network drops or returns, and send the waiting notes when it returns;
  // the background refresh below also listens to `online`.
  useEffect(() => {
    const update = () => {
      const online = app.isOnline()
      setBrowserOnline(online)
      if (!online) return
      // A past offline failure no longer describes the network once it is back.
      setSyncError((error) => (error?.kind === 'offline' ? null : error))
      // The notes kept while offline go now (AD-9), signed in or not: a failure keeps them.
      void app.sendNotes()
    }
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [app])

  /** What a sync says besides its snapshot: its error, the sign-in it lost, the time it succeeded. */
  const showResult = (result: SyncState) => {
    setSyncError(result.status === 'error' ? result : null)
    if (result.status === 'error' && result.kind === 'auth-expired') setSignedIn(false)
    setSynced(result.status === 'ok')
    if (result.status === 'ok') setRefreshedAt(new Date())
  }

  const sync = async (ref: string) => {
    setSyncing(true)
    const seen = choices.current
    const result = await app.sync(ref)
    setSnapshot(await afterChoice(seen, result.snapshot))
    showResult(result)
    setSyncing(false)
  }

  /** Opens another adventure by a sync towards it (story 3.10); a failure keeps the one shown, with its error. */
  const chooseAdventure = async (name: string) => {
    setSyncing(true)
    // A session chosen during the switch is shown, rebuilt from the cache, as after `sync`.
    const seen = ++choices.current
    const result = await app.chooseAdventure(app.savedRootFolder(), name)
    if (result) setSnapshot(await afterChoice(seen, result.snapshot))
    if (result) showResult(result)
    setSyncing(false)
  }

  useBackgroundRefresh({ app, enabled: signedIn && !paused, choices, afterChoice, setSnapshot, setRefreshedAt, setPaused })

  useEffect(() => {
    let active = true
    // Never waits for Drive nor Google: the cache alone decides the first screen.
    void app.loadFromCache().then((cached) => {
      if (!active) return
      setSnapshot((current) => current ?? cached)
      const saved = app.savedRootFolder()
      if (app.isSignedIn() && saved) void sync(saved)
    })
    return () => {
      active = false
    }
    // Runs once per session app; `sync` only uses it.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [app])

  /** Opens another session from the cache alone, without Drive; the diagnostics stay as they are. */
  const chooseSession = useCallback(
    async (number: number) => {
      choices.current += 1
      const next = await app.chooseSession(number)
      setSnapshot((current) => ({ ...next, diagnostics: current?.diagnostics ?? next.diagnostics }))
    },
    [app],
  )

  const signIn = async () => {
    setSigningIn(true)
    const outcome = await app.signIn()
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
    chooseAdventure,
  }
}

export type VaultState = ReturnType<typeof useVault>
