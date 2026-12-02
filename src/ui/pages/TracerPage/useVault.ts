import { useEffect, useState } from 'react'
import type { SignInResult, SyncState, Tracer, VaultSnapshot } from '../../../app/tracer'

export type SignInError = Extract<SignInResult, { status: 'error' }>
export type SyncError = Extract<SyncState, { status: 'error' }>

/** Page state: the cache is shown first, then Drive is synced once signed in (AD-8). */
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

  // Re-render when the network drops or returns; no sync on these events (lot 10).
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
    const result = await tracer.sync(ref)
    setSnapshot(result.snapshot)
    setSyncError(result.status === 'error' ? result : null)
    if (result.status === 'error' && result.kind === 'auth-expired') setSignedIn(false)
    setSynced(result.status === 'ok')
    setSyncing(false)
  }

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
    online: browserOnline && syncError?.kind !== 'offline',
    signIn,
    sync: () => sync(folder),
  }
}
