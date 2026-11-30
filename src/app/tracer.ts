import { isVaultError, type AuthSession, type LocalState, type VaultErrorKind, type VaultReader } from '../ports'
import { parseFolderRef } from '../domain/folderRef'
import { openLatestPreparation, type PreparationState } from './openLatestPreparation'

export type { OpenedPreparation, PreparationState } from './openLatestPreparation'
export type { VaultErrorKind } from '../ports'

export type SignInResult = { status: 'ok' } | { status: 'error'; kind: VaultErrorKind; detail?: string }

export interface TracerDeps {
  auth: AuthSession
  vault: VaultReader
  state: LocalState
}

const ROOT_FOLDER_KEY = 'vault-root'

/** Use cases of the first slice: sign in, remember the root folder, open the latest preparation. */
export function createTracer({ auth, vault, state }: TracerDeps) {
  return {
    isSignedIn: () => auth.isSignedIn(),

    async signIn(): Promise<SignInResult> {
      try {
        await auth.signIn()
        return { status: 'ok' }
      } catch (error) {
        if (isVaultError(error)) return { status: 'error', kind: error.kind, detail: error.detail }
        return { status: 'error', kind: 'forbidden', detail: String(error) }
      }
    },

    savedRootFolder: (): string => state.get(ROOT_FOLDER_KEY) ?? '',

    async openLatestPreparation(rootRef: string): Promise<PreparationState> {
      const rootId = parseFolderRef(rootRef)
      if (rootId) state.set(ROOT_FOLDER_KEY, rootId)
      const result = await openLatestPreparation(vault, rootRef)
      if (result.status === 'error' && result.kind === 'auth-expired') auth.invalidate()
      return result
    },
  }
}

export type Tracer = ReturnType<typeof createTracer>
