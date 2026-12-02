import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { LOCAL_ROOT_ID, localVaultReader } from '../adapters/local/localVaultReader'
import { createMemoryFileCache } from '../adapters/memory/memoryFileCache'
import { createMemoryLocalState, createMemoryLocalStore } from '../adapters/memory/memoryLocalState'
import { createMemoryTabLock } from '../adapters/memory/memoryTabLock'
import { VaultError, type AuthSession, type FileCache, type LocalState, type TabLock, type VaultReader } from '../ports'
import { playingSceneKey } from './sceneTracker'
import { createTracer, type OpenedPreparation, type PlayingScene, type TabRole } from './tracer'

const FIXTURE = fileURLToPath(new URL('../../fixtures/vault-exemple', import.meta.url))
const FOLDER_ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz012345'

function fakeAuth(signIn: () => Promise<void>) {
  const auth = { getToken: async () => 'token', signIn, isSignedIn: () => false, invalidate: vi.fn<() => void>() }
  return auth satisfies AuthSession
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
  createTracer({ auth, vault, cache, state: createMemoryLocalState(), lock: createMemoryTabLock() })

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

/** A tab of the app on the example vault: its own tracer over a storage and a lock shared with the other tabs. */
async function openTab(state: LocalState, lock: TabLock, cache: FileCache) {
  const tracer = createTracer({ auth: fakeAuth(async () => {}), vault: failingVault(new VaultError('offline')), cache, state, lock })
  const roles: TabRole[] = []
  const release = tracer.lead((role) => roles.push(role))
  const preparation = (await tracer.loadFromCache()).preparation as OpenedPreparation
  const session = { adventure: preparation.adventure, sessionNumber: preparation.sessionNumber, parts: preparation.content.parts }
  return { tracer, roles, release, session }
}

async function exampleCache() {
  const cache = createMemoryFileCache()
  await tracerWith(localVaultReader(FIXTURE), cache).sync(LOCAL_ROOT_ID)
  return cache
}

const playing = (scene: PlayingScene) => (scene.status === 'playing' ? scene.scene.key : null)

describe('createTracer: scene being played (AD-10)', () => {
  it('Marquer: marks scene 2 and keeps it after a reload', async () => {
    const cache = await exampleCache()
    const store = createMemoryLocalStore()
    const tab = await openTab(store.tab(), createMemoryTabLock(), cache)
    expect(tab.tracer.playingScene(tab.session)).toEqual({ status: 'none' })

    expect(playing(tab.tracer.playScene(tab.session, 2)!)).toEqual({ part: 1, scene: 2, title: 'La porte scellée' })

    const reloaded = await openTab(store.tab(), createMemoryTabLock(), cache)
    expect(reloaded.tracer.playingScene(reloaded.session)).toEqual({
      status: 'playing',
      scene: { key: { part: 1, scene: 2, title: 'La porte scellée' }, number: 2, partTitle: "L'approche" },
    })
  })

  it('keeps the scene per session: another session or adventure has none', async () => {
    const tab = await openTab(createMemoryLocalState(), createMemoryTabLock(), await exampleCache())
    tab.tracer.playScene(tab.session, 3)
    expect(tab.tracer.playingScene({ ...tab.session, sessionNumber: 1 })).toEqual({ status: 'none' })
    expect(tab.tracer.playingScene({ ...tab.session, adventure: 'Autre' })).toEqual({ status: 'none' })
  })

  it('Titre renommé: finds the scene by its rank, without rewriting what Allan marked', async () => {
    const state = createMemoryLocalState()
    const tab = await openTab(state, createMemoryTabLock(), await exampleCache())
    state.set(playingSceneKey(tab.session.adventure, 2), JSON.stringify({ part: 1, scene: 2, title: 'Ancien titre' }))
    expect(playing(tab.tracer.playingScene(tab.session))).toEqual({ part: 1, scene: 2, title: 'La porte scellée' })
    expect(JSON.parse(state.get(playingSceneKey(tab.session.adventure, 2))!)).toMatchObject({ title: 'Ancien titre' })
  })

  it('Scène supprimée: no scene played, and the scene comes back with its heading', async () => {
    const state = createMemoryLocalState()
    const tab = await openTab(state, createMemoryTabLock(), await exampleCache())
    const stored = JSON.stringify({ part: 2, scene: 1, title: 'La salle du gardien' })
    state.set(playingSceneKey(tab.session.adventure, 2), stored)
    const withoutScene = { ...tab.session, parts: tab.session.parts.slice(0, 1) }
    expect(tab.tracer.playingScene(withoutScene)).toEqual({ status: 'none' })
    expect(state.get(playingSceneKey(tab.session.adventure, 2))).toBe(stored)
    expect(playing(tab.tracer.playingScene(tab.session))).toEqual({ part: 2, scene: 1, title: 'La salle du gardien' })
  })

  it('Second onglet: reads only, follows the leading tab, and takes over when it closes', async () => {
    const cache = await exampleCache()
    const store = createMemoryLocalStore()
    const lock = createMemoryTabLock()
    const first = await openTab(store.tab(), lock, cache)
    const second = await openTab(store.tab(), lock, cache)
    expect(first.roles).toEqual(['leader'])
    expect(second.roles).toEqual(['follower'])

    const followed: PlayingScene[] = []
    second.tracer.watchPlayingScene(second.session, (scene) => followed.push(scene))
    expect(second.tracer.playScene(second.session, 1)).toBeNull()
    first.tracer.playScene(first.session, 3)
    expect(followed.map(playing)).toEqual([{ part: 2, scene: 1, title: 'La salle du gardien' }])
    expect(playing(second.tracer.playingScene(second.session))).toEqual({ part: 2, scene: 1, title: 'La salle du gardien' })

    first.release()
    expect(second.roles).toEqual(['follower', 'leader'])
    expect(playing(second.tracer.playScene(second.session, 1)!)).toMatchObject({ scene: 1 })
  })
})
