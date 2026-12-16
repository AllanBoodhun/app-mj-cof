import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import type { SessionApp, SyncState } from '../../../app/session'

type SyncError = Extract<SyncState, { status: 'error' }>

/**
 * The network as the browser sees it. Re-renders when it drops or returns, and sends the
 * waiting notes when it returns; the background refresh also listens to `online`.
 */
export function useBrowserOnline(app: SessionApp, setSyncError: Dispatch<SetStateAction<SyncError | null>>): boolean {
  const [browserOnline, setBrowserOnline] = useState(app.isOnline)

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
  }, [app, setSyncError])

  return browserOnline
}
