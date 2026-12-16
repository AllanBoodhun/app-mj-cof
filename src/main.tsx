// Composition root: the only place where adapters are wired (AD-1).
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { createNavigatorTabLock } from './adapters/browser-locks/navigatorTabLock'
import { createLocalStorageState, createSessionStorageState } from './adapters/browser-storage/localStorageState'
import { createDriveVaultReader } from './adapters/drive/driveVaultReader'
import { createDriveVaultWriter } from './adapters/drive/driveVaultWriter'
import { createGoogleAuth } from './adapters/google-auth/googleAuth'
import { createIndexedDbFileCache } from './adapters/indexeddb/indexedDbFileCache'
import { createIndexedDbNoteOutbox } from './adapters/indexeddb/indexedDbNoteOutbox'
import { createSessionApp } from './app/session'
import { SessionPage } from './ui/pages/SessionPage'
import './ui/styles/global.scss'

// AD-8: the application shell is cached by a service worker so that it starts offline.
// No reload when a new version is waiting: it applies at the next natural reload.
registerSW({ immediate: true, onNeedRefresh: () => undefined })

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
