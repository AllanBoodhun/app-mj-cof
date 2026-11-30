// Composition root: the only place where adapters are wired (AD-1).
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createLocalStorageState } from './adapters/browser-storage/localStorageState'
import { createDriveVaultReader } from './adapters/drive/driveVaultReader'
import { createGoogleAuth } from './adapters/google-auth/googleAuth'
import { createTracer } from './app/tracer'
import { TracerPage } from './ui/pages/TracerPage'
import './ui/styles/global.scss'

const auth = createGoogleAuth(import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '')
const tracer = createTracer({
  auth,
  vault: createDriveVaultReader(auth),
  state: createLocalStorageState(),
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TracerPage tracer={tracer} />
  </StrictMode>,
)
