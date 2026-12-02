import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { LOCAL_ROOT_ID, localVaultReader } from '../adapters/local/localVaultReader'
import { createMemoryFileCache } from '../adapters/memory/memoryFileCache'
import { VaultError, type AuthSession, type FileCache, type LocalState, type VaultReader } from '../ports'
import { createTracer } from './tracer'

const FIXTURE = fileURLToPath(new URL('../../fixtures/vault-exemple', import.meta.url))
const FOLDER_ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz012345'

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

const tracerWith = (vault: VaultReader, cache: FileCache = createMemoryFileCache(), auth = fakeAuth(async () => {})) =>
  createTracer({ auth, vault, cache, state: memoryState() })

const EXPECTED_SESSION = {
  adventure: "La Crypte d'Essai",
  sessionNumber: 2,
  sessionTitle: 'La crypte',
  sessionFolder: '02 - La crypte',
  outline: {
    parts: [
      { title: "L'approche", implicit: false, scenes: ['Le cimetière sous la lune', 'La porte scellée'] },
      { title: 'La crypte', implicit: false, scenes: ['La salle du gardien'] },
    ],
    diagnostics: [],
  },
  content: expect.objectContaining({
    parts: [
      expect.objectContaining({ title: "L'approche", scenes: [expect.objectContaining({ title: 'Le cimetière sous la lune' }), expect.objectContaining({ title: 'La porte scellée' })] }),
      expect.objectContaining({ title: 'La crypte', scenes: [expect.objectContaining({ title: 'La salle du gardien' })] }),
    ],
  }),
  entities: expect.objectContaining({
    groups: [
      expect.objectContaining({ kind: 'pc', entities: [expect.objectContaining({ name: 'Héloïse Brume' }), expect.objectContaining({ name: 'Lysandre' })] }),
      expect.objectContaining({ kind: 'npc', entities: ['Gardien de cendre', 'Grimm Forgeval', 'Mère Ortie'].map((name) => expect.objectContaining({ name })) }),
      expect.objectContaining({ kind: 'place', entities: ['Combe-Grise', 'Crypte oubliée'].map((name) => expect.objectContaining({ name })) }),
      expect.objectContaining({ kind: 'faction', entities: [expect.objectContaining({ name: 'Veilleurs gris' })] }),
      expect.objectContaining({ kind: 'mentioned', entities: ['Plan du cimetière', 'Rat géant', 'Val-Morne'].map((name) => expect.objectContaining({ name })) }),
    ],
  }),
  cards: expect.any(Map),
  resolveLink: expect.any(Function),
}

describe('createTracer: sign-in', () => {
  it('reports a refused or blocked Google sign-in as a typed error with its detail', async () => {
    const auth = fakeAuth(async () => {
      throw new VaultError('forbidden', 'access_denied')
    })
    const tracer = tracerWith(failingVault(new VaultError('not-found')), undefined, auth)
    expect(await tracer.signIn()).toEqual({ status: 'error', kind: 'forbidden', detail: 'access_denied' })
  })

  it('treats an unexpected sign-in failure as forbidden', async () => {
    const auth = fakeAuth(async () => {
      throw new Error('popup_closed')
    })
    expect(await tracerWith(failingVault(new VaultError('not-found')), undefined, auth).signIn()).toMatchObject({
      status: 'error',
      kind: 'forbidden',
    })
  })
})

describe('createTracer: cache first, then sync', () => {
  it('first load: syncs the example vault and shows session 02 (highest NN with a preparation)', async () => {
    const tracer = tracerWith(localVaultReader(FIXTURE))
    expect(await tracer.loadFromCache()).toEqual({ cached: false, preparation: null, diagnostics: [] })

    const result = await tracer.sync(LOCAL_ROOT_ID)

    expect(result).toEqual({ status: 'ok', snapshot: { cached: true, preparation: EXPECTED_SESSION, diagnostics: [] } })
  })

  it('gives the cards of the session and resolves its links, so that the UI never imports the domain (AD-1)', async () => {
    const tracer = tracerWith(localVaultReader(FIXTURE))
    const { snapshot } = await tracer.sync(LOCAL_ROOT_ID)
    const preparation = snapshot.preparation
    expect(preparation?.cards.get('grimm forgeval')).toMatchObject({ name: 'Grimm Forgeval', kind: 'npc', hasSheet: true })
    expect(preparation?.cards.get('val-morne')).toMatchObject({ kind: 'mentioned', hasSheet: false })
    expect(preparation?.resolveLink("Aventures/La Crypte d'Essai/Personnages/Grimm Forgeval")).toBe('grimm forgeval')
    expect(preparation?.resolveLink('Attaque surprise')).toBeNull()
    expect(preparation?.resolveLink('Carte de la lande.pdf')).toBeNull()
  })

  it('offline reload: shows the same session from the cache alone, without Drive or Google', async () => {
    const cache = createMemoryFileCache()
    await tracerWith(localVaultReader(FIXTURE), cache).sync(LOCAL_ROOT_ID)

    const offline = failingVault(new VaultError('offline', 'Failed to fetch'))
    const auth = fakeAuth(async () => {
      throw new VaultError('offline')
    })
    const tracer = tracerWith(offline, cache, auth)

    expect((await tracer.loadFromCache()).preparation).toEqual(EXPECTED_SESSION)
    const failed = await tracer.sync(LOCAL_ROOT_ID)
    expect(failed).toMatchObject({ status: 'error', kind: 'offline', snapshot: { preparation: EXPECTED_SESSION } })
  })

  it('keeps showing the cache and forgets the token when the token expired during the sync', async () => {
    const cache = createMemoryFileCache()
    await tracerWith(localVaultReader(FIXTURE), cache).sync(LOCAL_ROOT_ID)
    const auth = fakeAuth(async () => {})
    const tracer = tracerWith(failingVault(new VaultError('auth-expired')), cache, auth)

    const result = await tracer.sync(LOCAL_ROOT_ID)

    expect(result).toMatchObject({ status: 'error', kind: 'auth-expired', snapshot: { preparation: EXPECTED_SESSION } })
    expect(auth.invalidate).toHaveBeenCalledOnce()
  })

  it('shows the last sync diagnostics after a reload, each once', async () => {
    const cache = createMemoryFileCache()
    const tree = (adventureFile: boolean): VaultReader => ({
      listChildren: async (id) =>
        ({
          [LOCAL_ROOT_ID]: [{ id: 'adv', name: 'Aventures', isFolder: true }],
          adv: [{ id: 'a', name: 'A', isFolder: true }],
          a: adventureFile ? [{ id: 'f', name: 'Aventure.md', isFolder: false, checksum: '1' }] : [{ id: 's', name: 'Séances', isFolder: true }],
          s: [{ id: 'one', name: '01 - Un', isFolder: true }],
          one: [{ id: 'p', name: 'Préparation.md', isFolder: false, checksum: '1' }],
        })[id] ?? [],
      readText: async () => '',
    })
    const synced = await tracerWith(tree(false), cache).sync(LOCAL_ROOT_ID)
    expect(synced.snapshot.diagnostics).toEqual([
      { message: 'Aventure.md manquant', path: 'Aventures/A' },
      { message: 'Fichier vide dans Drive', path: 'Aventures/A/Séances/01 - Un/Préparation.md' },
    ])
    const reloaded = await tracerWith(failingVault(new VaultError('offline')), cache).loadFromCache()
    expect(reloaded.diagnostics).toEqual(synced.snapshot.diagnostics)
  })

  it('behaves as an empty cache when the storage cannot be read', async () => {
    const broken = { ...createMemoryFileCache(), list: async () => Promise.reject(new Error('blocked')) }
    expect(await tracerWith(localVaultReader(FIXTURE), broken).loadFromCache()).toMatchObject({ cached: false })
  })
})

describe('createTracer: root folder', () => {
  it('remembers the root folder it synced', async () => {
    const tracer = tracerWith(failingVault(new VaultError('not-found')))
    await tracer.sync(`  ${FOLDER_ID}  `)
    expect(tracer.savedRootFolder()).toBe(FOLDER_ID)
  })

  it('saves only the parsed folder ID, and never invalid text', async () => {
    const tracer = tracerWith(failingVault(new VaultError('not-found')))
    await tracer.sync(`https://drive.google.com/drive/folders/${FOLDER_ID}?usp=sharing`)
    expect(await tracer.sync('mon dossier')).toMatchObject({ status: 'error', kind: 'not-found' })
    expect(tracer.savedRootFolder()).toBe(FOLDER_ID)
  })
})
