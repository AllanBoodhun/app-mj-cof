// Composition root: the only place where adapters are wired (AD-1).
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createNavigatorTabLock } from './adapters/browser-locks/navigatorTabLock'
import { createLocalStorageState, createSessionStorageState } from './adapters/browser-storage/localStorageState'
import { createDriveVaultReader } from './adapters/drive/driveVaultReader'
import { createDriveVaultWriter } from './adapters/drive/driveVaultWriter'
import { createGoogleAuth } from './adapters/google-auth/googleAuth'
import { createIndexedDbFileCache } from './adapters/indexeddb/indexedDbFileCache'
import { createIndexedDbNoteOutbox } from './adapters/indexeddb/indexedDbNoteOutbox'
import { openWaitingVersion } from './adapters/service-worker/openWaitingVersion'
import { registerAppShell } from './adapters/service-worker/registerAppShell'
import { createSessionApp } from './app/session'
import { SessionPage } from './ui/pages/SessionPage'
import './ui/styles/global.scss'

function start() {
  // AD-8: the application shell is cached by a service worker so that it starts offline.
  // A rendered tab never reloads, even when another tab switches to a new version.
  registerAppShell()

  const auth = createGoogleAuth(import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '')
  const app = createSessionApp({
    auth,
    vault: createDriveVaultReader(auth),
    writer: createDriveVaultWriter(auth),
    outbox: createIndexedDbNoteOutbox(),
    cache: createIndexedDbFileCache(),
    state: createLocalStorageState(),
    tab: createSessionStorageState(),
    lock: createNavigatorTabLock(),
    isOnline: () => navigator.onLine,
  })

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <SessionPage app={app} />
    </StrictMode>,
  )
}

// A new version already downloaded and waiting opens at load time, before any render:
// it takes the control, then the page reloads once (a session guard prevents loops).
void openWaitingVersion().then((outcome) => {
  if (outcome === 'current') start()
})
