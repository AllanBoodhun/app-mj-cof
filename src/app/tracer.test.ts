import { describe, expect, it, vi } from 'vitest'
import { VaultError, type AuthSession, type LocalState, type VaultReader } from '../ports'
import { createTracer } from './tracer'

function fakeAuth(signIn: () => Promise<void>) {
  const auth = { getToken: async () => 'token', signIn, isSignedIn: () => false, invalidate: vi.fn<() => void>() }
  return auth satisfies AuthSession
}

const memoryState = (): LocalState => {
  const values = new Map<string, string>()
  return { get: (key) => values.get(key) ?? null, set: (key, value) => void values.set(key, value) }
}

const failingVault = (error: VaultError): VaultReader => ({
  listChildren: async () => {
    throw error
  },
  readText: async () => {
    throw error
  },
})

describe('createTracer', () => {
  it('reports a refused or blocked Google sign-in as a typed error with its detail', async () => {
    const auth = fakeAuth(async () => {
      throw new VaultError('forbidden', 'access_denied')
    })
    const tracer = createTracer({ auth, vault: failingVault(new VaultError('not-found')), state: memoryState() })

    expect(await tracer.signIn()).toEqual({ status: 'error', kind: 'forbidden', detail: 'access_denied' })
  })

  it('treats an unexpected sign-in failure as forbidden', async () => {
    const tracer = createTracer({
      auth: fakeAuth(async () => {
        throw new Error('popup_closed')
      }),
      vault: failingVault(new VaultError('not-found')),
      state: memoryState(),
    })

    expect(await tracer.signIn()).toMatchObject({ status: 'error', kind: 'forbidden' })
  })

  it('forgets the token and reports auth-expired when the token expired', async () => {
    const auth = fakeAuth(async () => {})
    const tracer = createTracer({ auth, vault: failingVault(new VaultError('auth-expired')), state: memoryState() })

    const result = await tracer.openLatestPreparation('1AbCdEfGhIjKlMnOpQrStUvWxYz012345')

    expect(result).toMatchObject({ status: 'error', kind: 'auth-expired' })
    expect(auth.invalidate).toHaveBeenCalledOnce()
  })

  it('remembers the root folder it opened', async () => {
    const state = memoryState()
    const tracer = createTracer({ auth: fakeAuth(async () => {}), vault: failingVault(new VaultError('not-found')), state })

    await tracer.openLatestPreparation('  1AbCdEfGhIjKlMnOpQrStUvWxYz012345  ')

    expect(tracer.savedRootFolder()).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz012345')
  })

  it('saves only the parsed folder ID, and never invalid text', async () => {
    const state = memoryState()
    const tracer = createTracer({ auth: fakeAuth(async () => {}), vault: failingVault(new VaultError('not-found')), state })

    await tracer.openLatestPreparation('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz012345?usp=sharing')
    await tracer.openLatestPreparation('mon dossier')

    expect(tracer.savedRootFolder()).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz012345')
  })
})
