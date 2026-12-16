import { cp, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LOCAL_ROOT_ID, localVaultReader } from '../adapters/local/localVaultReader'
import { localVaultWriter } from '../adapters/local/localVaultWriter'
import { createMemoryFileCache } from '../adapters/memory/memoryFileCache'
import { createMemoryLocalState, createMemoryLocalStore } from '../adapters/memory/memoryLocalState'
import { createMemoryNoteOutbox } from '../adapters/memory/memoryNoteOutbox'
import { createMemoryTabLock } from '../adapters/memory/memoryTabLock'
import { createMemoryVaultChanges, noVaultChanges } from '../adapters/memory/memoryVaultChanges'
import {
  CHANGES_TOKEN_KEY,
  CHOSEN_ADVENTURE,
  currentSessionKey,
  playingSceneKey,
  SESSION_FOLDERS_KEY,
  VaultError,
  type AuthSession,
  type FileCache,
  type LocalState,
  type TabLock,
  type VaultChanges,
  type VaultReader,
} from '../ports'
import { createSessionApp, sameContent, type OpenedPreparation, type PlayingScene, type TabRole } from './session'

const FIXTURE = fileURLToPath(new URL('../../fixtures/vault-exemple', import.meta.url))
const FOLDER_ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz012345'

function fakeAuth(signIn: () => Promise<void>) {
  const auth = { getToken: async () => 'token', signIn, isSignedIn: () => false, invalidate: vi.fn<() => void>() }
  return auth satisfies AuthSession
}

const failingVault = (error: VaultError): VaultReader & VaultChanges => {
  const fail = async (): Promise<never> => {
    throw error
  }
  return { listChildren: fail, readText: fail, startPageToken: fail, listChanges: fail }
}

const appWith = (
  vault: VaultReader & Partial<VaultChanges>,
  cache: FileCache = createMemoryFileCache(),
  auth = fakeAuth(async () => {}),
) =>
  createSessionApp({
    outbox: createMemoryNoteOutbox(),
    auth,
    vault: { ...noVaultChanges(), ...vault },
    cache,
    state: createMemoryLocalState(),
    lock: createMemoryTabLock(),
  })

const EXPECTED_SESSION = {
  adventure: "La Crypte d'Essai",
  sessionNumber: 2,
  sessionTitle: 'La crypte',
  sessionFolder: '02 - La crypte',
  // The local vault's IDs are paths (`localPaths.ts`): the session folder's ID is its path.
  sessionFolderId: "Aventures/La Crypte d'Essai/Séances/02 - La crypte",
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
  journal: ['Le cimetière sous la lune', 'La porte scellée', 'La salle du gardien'].map((scene) =>
    expect.objectContaining({ kind: 'note', note: expect.objectContaining({ scene }) }),
  ),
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
  searchNames: expect.any(Function),
  sessionCards: expect.any(Map),
  ruleCards: expect.any(Map),
  noteCards: expect.any(Map),
  cardOf: expect.any(Function),
  search: expect.any(Function),
}

describe('createSessionApp: sign-in', () => {
  it('reports a refused or blocked Google sign-in as a typed error with its detail', async () => {
    const auth = fakeAuth(async () => {
      throw new VaultError('forbidden', 'access_denied')
    })
    const app = appWith(failingVault(new VaultError('not-found')), undefined, auth)
    expect(await app.signIn()).toEqual({ status: 'error', kind: 'forbidden', detail: 'access_denied' })
  })

  it('treats an unexpected sign-in failure as forbidden', async () => {
    const auth = fakeAuth(async () => {
      throw new Error('popup_closed')
    })
    expect(await appWith(failingVault(new VaultError('not-found')), undefined, auth).signIn()).toMatchObject({
      status: 'error',
      kind: 'forbidden',
    })
  })
})

describe('createSessionApp: cache first, then sync', () => {
  it('first load: syncs the example vault and shows session 02 (the proposed session)', async () => {
    const app = appWith(localVaultReader(FIXTURE))
    expect(await app.loadFromCache()).toEqual({ cached: false, preparation: null, sessions: [], missingSession: null, diagnostics: [] })

    const result = await app.sync(LOCAL_ROOT_ID)

    expect(result).toEqual({
      status: 'ok',
      snapshot: {
        cached: true,
        preparation: EXPECTED_SESSION,
        sessions: [
          { number: 2, title: 'La crypte', hasReport: true, proposed: true },
          { number: 1, title: expect.any(String), hasReport: false, proposed: false },
        ],
        missingSession: null,
        diagnostics: [],
        home: expect.objectContaining({ adventure: "La Crypte d'Essai" }),
      },
    })
  })

  it('gives the cards of the session and resolves its links, so that the UI never imports the domain (AD-1)', async () => {
    const app = appWith(localVaultReader(FIXTURE))
    const { snapshot } = await app.sync(LOCAL_ROOT_ID)
    const preparation = snapshot.preparation
    expect(preparation?.cards.get('grimm forgeval')).toMatchObject({ name: 'Grimm Forgeval', kind: 'npc', hasSheet: true })
    expect(preparation?.cards.get('val-morne')).toMatchObject({ kind: 'mentioned', hasSheet: false })
    expect(preparation?.resolveLink("Aventures/La Crypte d'Essai/Personnages/Grimm Forgeval")).toBe('grimm forgeval')
    expect(preparation?.resolveLink('Attaque surprise')).toBe('\u0000regle/attaque surprise')
    expect(preparation?.resolveLink('Carte de la lande.pdf')).toBeNull()
  })

  it('offline reload: shows the same session from the cache alone, without Drive or Google', async () => {
    const cache = createMemoryFileCache()
    await appWith(localVaultReader(FIXTURE), cache).sync(LOCAL_ROOT_ID)

    const offline = failingVault(new VaultError('offline', 'Failed to fetch'))
    const auth = fakeAuth(async () => {
      throw new VaultError('offline')
    })
    const app = appWith(offline, cache, auth)

    expect((await app.loadFromCache()).preparation).toEqual(EXPECTED_SESSION)
    const failed = await app.sync(LOCAL_ROOT_ID)
    expect(failed).toMatchObject({ status: 'error', kind: 'offline', snapshot: { preparation: EXPECTED_SESSION } })
  })

  it('keeps showing the cache and forgets the token when the token expired during the sync', async () => {
    const cache = createMemoryFileCache()
    await appWith(localVaultReader(FIXTURE), cache).sync(LOCAL_ROOT_ID)
    const auth = fakeAuth(async () => {})
    const app = appWith(failingVault(new VaultError('auth-expired')), cache, auth)

    const result = await app.sync(LOCAL_ROOT_ID)

    expect(result).toMatchObject({ status: 'error', kind: 'auth-expired', snapshot: { preparation: EXPECTED_SESSION } })
    expect(auth.invalidate).not.toHaveBeenCalled()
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
    const synced = await appWith(tree(false), cache).sync(LOCAL_ROOT_ID)
    expect(synced.snapshot.diagnostics).toEqual([
      { message: 'Aventure.md manquant', path: 'Aventures/A' },
      { message: 'Fichier vide dans Drive', path: 'Aventures/A/Séances/01 - Un/Préparation.md' },
    ])
    const reloaded = await appWith(failingVault(new VaultError('offline')), cache).loadFromCache()
    expect(reloaded.diagnostics).toEqual(synced.snapshot.diagnostics)
  })

  it('behaves as an empty cache when the storage cannot be read', async () => {
    const broken = { ...createMemoryFileCache(), list: async () => Promise.reject(new Error('blocked')) }
    expect(await appWith(localVaultReader(FIXTURE), broken).loadFromCache()).toMatchObject({ cached: false })
  })
})

describe('createSessionApp: root folder', () => {
  it('remembers the root folder it synced', async () => {
    const app = appWith(failingVault(new VaultError('not-found')))
    await app.sync(`  ${FOLDER_ID}  `)
    expect(app.savedRootFolder()).toBe(FOLDER_ID)
  })

  it('saves only the parsed folder ID, and never invalid text', async () => {
    const app = appWith(failingVault(new VaultError('not-found')))
    await app.sync(`https://drive.google.com/drive/folders/${FOLDER_ID}?usp=sharing`)
    expect(await app.sync('mon dossier')).toMatchObject({ status: 'error', kind: 'not-found' })
    expect(app.savedRootFolder()).toBe(FOLDER_ID)
  })
  it('Synchro vers un nouveau dossier qui échoue: keeps the chosen folder, while the reading stays on the cached one', async () => {
    const reader = localVaultReader(FIXTURE)
    const vault: VaultReader = {
      listChildren: async (id) => {
        if (id === FOLDER_ID) throw new VaultError('forbidden', 'refusé')
        return reader.listChildren(id)
      },
      readText: (id) => reader.readText(id),
    }
    const cache = createMemoryFileCache()
    const app = appWith(vault, cache)
    await app.sync(LOCAL_ROOT_ID)

    const failed = await app.sync(FOLDER_ID)

    expect(failed).toMatchObject({ status: 'error', kind: 'forbidden', detail: 'refusé', snapshot: { preparation: EXPECTED_SESSION } })
    expect(app.savedRootFolder()).toBe(FOLDER_ID)
    expect(await cache.getRootId()).toBe(LOCAL_ROOT_ID)
    expect((await app.loadFromCache()).preparation).toEqual(EXPECTED_SESSION)
  })
})

/** A tab of the app on the example vault: its own session app over a storage and a lock shared with the other tabs. */
async function openTab(state: LocalState, lock: TabLock, cache: FileCache) {
  const app = createSessionApp({ outbox: createMemoryNoteOutbox(), auth: fakeAuth(async () => {}), vault: failingVault(new VaultError('offline')), cache, state, lock })
  const roles: TabRole[] = []
  const release = app.lead((role) => roles.push(role))
  const preparation = (await app.loadFromCache()).preparation as OpenedPreparation
  const session = { adventure: preparation.adventure, sessionNumber: preparation.sessionNumber, parts: preparation.content.parts, journal: preparation.journal }
  return { app, roles, release, session, journal: preparation.journal }
}

async function exampleCache() {
  const cache = createMemoryFileCache()
  await appWith(localVaultReader(FIXTURE), cache).sync(LOCAL_ROOT_ID)
  return cache
}

const playing = (scene: PlayingScene) => (scene.status === 'playing' ? scene.scene.key : null)

describe('createSessionApp: scene being played (AD-10)', () => {
  it('Marquer: marks scene 2 and keeps it after a reload', async () => {
    const cache = await exampleCache()
    const store = createMemoryLocalStore()
    const tab = await openTab(store.tab(), createMemoryTabLock(), cache)
    // Without a note in the journal, nothing is deduced.
    expect(tab.app.playingScene({ ...tab.session, journal: [] })).toEqual({ status: 'none' })

    expect(playing(tab.app.playScene(tab.session, 2)!)).toEqual({ part: 1, scene: 2, title: 'La porte scellée' })

    const reloaded = await openTab(store.tab(), createMemoryTabLock(), cache)
    expect(reloaded.app.playingScene(reloaded.session)).toEqual({
      status: 'playing',
      scene: { key: { part: 1, scene: 2, title: 'La porte scellée' }, number: 2, partTitle: "L'approche" },
    })
  })

  it('Déduite: with nothing kept, the scene of the last note, never kept on the device', async () => {
    const store = createMemoryLocalStore()
    const state = store.tab()
    const tab = await openTab(state, createMemoryTabLock(), await exampleCache())
    const session = { ...tab.session, journal: tab.journal }
    expect(tab.app.playingScene(session)).toEqual({
      status: 'playing',
      scene: { key: { part: 2, scene: 1, title: 'La salle du gardien' }, number: 3, partTitle: 'La crypte' },
      deduced: true,
    })
    expect(state.get(playingSceneKey(session.adventure, 2))).toBeNull()
  })

  it('Confirmer: marking the deduced scene keeps it, without the mention', async () => {
    const state = createMemoryLocalState()
    const tab = await openTab(state, createMemoryTabLock(), await exampleCache())
    const session = { ...tab.session, journal: tab.journal }
    expect(tab.app.playScene(session, 3)).toEqual({ status: 'playing', scene: expect.objectContaining({ number: 3 }) })
    expect(tab.app.playingScene(session)).not.toHaveProperty('deduced')
    expect(JSON.parse(state.get(playingSceneKey(session.adventure, 2))!)).toMatchObject({ part: 2, scene: 1 })
  })

  it('Gardée introuvable: a kept value prevents the deduction, even when its scene is gone', async () => {
    const state = createMemoryLocalState()
    const tab = await openTab(state, createMemoryTabLock(), await exampleCache())
    state.set(playingSceneKey(tab.session.adventure, 2), JSON.stringify({ part: 9, scene: 1, title: 'Disparue' }))
    expect(tab.app.playingScene({ ...tab.session, journal: tab.journal })).toEqual({ status: 'none' })
  })

  it('Second onglet: a following tab shows the deduced scene and hears it once another tab marks one', async () => {
    const cache = await exampleCache()
    const store = createMemoryLocalStore()
    const lock = createMemoryTabLock()
    const first = await openTab(store.tab(), lock, cache)
    const second = await openTab(store.tab(), lock, cache)
    const session = { ...second.session, journal: second.journal }
    expect(second.app.playingScene(session)).toMatchObject({ deduced: true, scene: { number: 3 } })
    const followed: PlayingScene[] = []
    second.app.watchPlayingScene(session, (scene) => followed.push(scene))
    first.app.playScene({ ...first.session, journal: first.journal }, 1)
    expect(followed).toEqual([{ status: 'playing', scene: expect.objectContaining({ number: 1 }) }])
  })

  it('keeps the scene per session: another session or adventure has none', async () => {
    const tab = await openTab(createMemoryLocalState(), createMemoryTabLock(), await exampleCache())
    tab.app.playScene(tab.session, 3)
    // Session 01 has no journal; the scene kept in session 02 never stands for another session or adventure.
    expect(tab.app.playingScene({ ...tab.session, sessionNumber: 1, journal: [] })).toEqual({ status: 'none' })
    expect(tab.app.playingScene({ ...tab.session, adventure: 'Autre', journal: [] })).toEqual({ status: 'none' })
  })

  it('Titre renommé: finds the scene by its rank, without rewriting what Allan marked', async () => {
    const state = createMemoryLocalState()
    const tab = await openTab(state, createMemoryTabLock(), await exampleCache())
    state.set(playingSceneKey(tab.session.adventure, 2), JSON.stringify({ part: 1, scene: 2, title: 'Ancien titre' }))
    expect(playing(tab.app.playingScene(tab.session))).toEqual({ part: 1, scene: 2, title: 'La porte scellée' })
    expect(JSON.parse(state.get(playingSceneKey(tab.session.adventure, 2))!)).toMatchObject({ title: 'Ancien titre' })
  })

  it('Scène supprimée: no scene played, and the scene comes back with its heading', async () => {
    const state = createMemoryLocalState()
    const tab = await openTab(state, createMemoryTabLock(), await exampleCache())
    const stored = JSON.stringify({ part: 2, scene: 1, title: 'La salle du gardien' })
    state.set(playingSceneKey(tab.session.adventure, 2), stored)
    const withoutScene = { ...tab.session, parts: tab.session.parts.slice(0, 1) }
    expect(tab.app.playingScene(withoutScene)).toEqual({ status: 'none' })
    expect(state.get(playingSceneKey(tab.session.adventure, 2))).toBe(stored)
    expect(playing(tab.app.playingScene(tab.session))).toEqual({ part: 2, scene: 1, title: 'La salle du gardien' })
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
    second.app.watchPlayingScene(second.session, (scene) => followed.push(scene))
    expect(second.app.playScene(second.session, 1)).toBeNull()
    first.app.playScene(first.session, 3)
    expect(followed.map(playing)).toEqual([{ part: 2, scene: 1, title: 'La salle du gardien' }])
    expect(playing(second.app.playingScene(second.session))).toEqual({ part: 2, scene: 1, title: 'La salle du gardien' })

    first.release()
    expect(second.roles).toEqual(['follower', 'leader'])
    expect(playing(second.app.playScene(second.session, 1)!)).toMatchObject({ scene: 1 })
  })
})

const ADV = "Aventures/La Crypte d'Essai"
const PREP = `${ADV}/Séances/02 - La crypte/Préparation.md`

describe('createSessionApp: background refresh', () => {
  let dir = ''
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true })
    dir = ''
  })

  /** A copy of the example vault, its change feed, and a session app synced on it that records Drive calls. */
  async function syncedTab() {
    dir = await mkdtemp(join(tmpdir(), 'vault-'))
    await cp(FIXTURE, dir, { recursive: true })
    const local = localVaultReader(dir)
    const changes = createMemoryVaultChanges()
    const calls = { listChildren: 0, reads: [] as string[] }
    const vault: VaultReader & VaultChanges = {
      listChildren: (id) => {
        calls.listChildren += 1
        return local.listChildren(id)
      },
      readText: (id) => {
        calls.reads.push(id)
        return local.readText(id)
      },
      startPageToken: changes.startPageToken,
      listChanges: changes.listChanges,
    }
    const cache = createMemoryFileCache()
    const auth = fakeAuth(async () => {})
    const app = createSessionApp({ outbox: createMemoryNoteOutbox(), auth, vault, cache, state: createMemoryLocalState(), lock: createMemoryTabLock() })
    expect(await app.sync(LOCAL_ROOT_ID)).toMatchObject({ status: 'ok' })
    const reset = () => {
      calls.listChildren = 0
      calls.reads = []
      changes.calls.listChanges = 0
      changes.calls.startPageToken = 0
    }
    reset()
    return { app, changes, calls, cache, auth, reset, at: (path: string) => join(dir, path) }
  }

  it('Cache d’avant: without session folder IDs, the refresh syncs everything, writes them and shows them (AD-9)', async () => {
    const tab = await syncedTab()
    // A cache written by the version before: no `session-folders` meta, until a sync writes it.
    let written = false
    const getMeta = tab.cache.getMeta.bind(tab.cache)
    const setMeta = tab.cache.setMeta.bind(tab.cache)
    vi.spyOn(tab.cache, 'getMeta').mockImplementation(async (key) => (key === SESSION_FOLDERS_KEY && !written ? null : getMeta(key)))
    vi.spyOn(tab.cache, 'setMeta').mockImplementation(async (key, value) => {
      if (key === SESSION_FOLDERS_KEY) written = true
      await setMeta(key, value)
    })

    const result = await tab.app.poll(LOCAL_ROOT_ID)

    expect(tab.calls.listChildren).toBeGreaterThan(0)
    expect(written).toBe(true)
    expect(result).toMatchObject({ status: 'ok', snapshot: { preparation: { sessionFolderId: `${ADV}/Séances/02 - La crypte` } } })
    tab.reset()
    expect(await tab.app.poll(LOCAL_ROOT_ID)).toEqual({ status: 'unchanged' })
    expect(tab.calls.listChildren).toBe(0)
    vi.restoreAllMocks()
  })

  it('Ligne ajoutée: reads again only the edited preparation and rebuilds the snapshot', async () => {
    const tab = await syncedTab()
    await writeFile(tab.at(PREP), '# Nouvelle partie\n## Nouvelle scène\n')
    tab.changes.push({ fileId: PREP, removed: false, parents: [`${ADV}/Séances/02 - La crypte`] })

    const result = await tab.app.poll(LOCAL_ROOT_ID)

    expect(result.status).toBe('ok')
    if (result.status !== 'ok') return
    expect(result.snapshot.preparation?.outline.parts).toEqual([{ title: 'Nouvelle partie', implicit: false, scenes: ['Nouvelle scène'] }])
    expect(tab.calls.reads).toEqual([PREP])
  })

  it('Journal en double: a mark alone rebuilds the snapshot with the diagnostic, removing the duplicate clears it (story 3.12)', async () => {
    const session = `${ADV}/Séances/02 - La crypte`
    const tab = await syncedTab()
    await writeFile(tab.at(`${session}/Notes.md`), '- note\n')
    tab.changes.push({ fileId: `${session}/Notes.md`, removed: false, parents: [session] })
    expect(await tab.app.poll(LOCAL_ROOT_ID)).toMatchObject({ status: 'ok', snapshot: { diagnostics: [] } })

    // Two marks, metadata only: no file is read again, yet the diagnostic shows.
    const writer = localVaultWriter(dir)
    await writer.markJournal(`${session}/Journal.md`)
    await writer.markJournal(`${session}/Notes.md`)
    tab.changes.push({ fileId: `${session}/Notes.md`, removed: false, parents: [session] })
    tab.reset()
    const duplicate = { path: session, message: 'Journaux en double : les notes vont dans « Journal.md »' }
    expect(await tab.app.poll(LOCAL_ROOT_ID)).toMatchObject({ status: 'ok', snapshot: { diagnostics: [duplicate] } })
    expect(tab.calls.reads).toEqual([])
    expect(await tab.app.poll(LOCAL_ROOT_ID)).toEqual({ status: 'unchanged' })

    await rm(tab.at(`${session}/Notes.md`))
    tab.changes.push({ fileId: `${session}/Notes.md`, removed: true })
    expect(await tab.app.poll(LOCAL_ROOT_ID)).toMatchObject({ status: 'ok', snapshot: { diagnostics: [] } })
  })

  it('Aucun changement: polling for a while only lists changes, never lists nor reads the vault', async () => {
    const tab = await syncedTab()
    for (let round = 0; round < 10; round += 1) expect(await tab.app.poll(LOCAL_ROOT_ID)).toEqual({ status: 'unchanged' })
    expect(tab.changes.calls).toEqual({ listChanges: 10, startPageToken: 0 })
    expect(tab.calls).toEqual({ listChildren: 0, reads: [] })
  })

  it('Hors portée: a change in another folder lists nothing and reads nothing', async () => {
    const tab = await syncedTab()
    tab.changes.push({ fileId: 'Sources/Livre.md', removed: false, parents: ['Sources'] })
    expect(await tab.app.poll(LOCAL_ROOT_ID)).toEqual({ status: 'unchanged' })
    expect(tab.calls).toEqual({ listChildren: 0, reads: [] })
    // The token moved on: the same change is not seen twice.
    expect(await tab.app.poll(LOCAL_ROOT_ID)).toEqual({ status: 'unchanged' })
  })

  it('Fichier ajouté: a new sheet in Personnages/ shows in the panel', async () => {
    const tab = await syncedTab()
    const sheet = `${ADV}/Personnages/Mère Ortie.md`
    await writeFile(tab.at(sheet), '---\ntype: personnage\nrole: pnj\nresume: Herboriste.\n---\n# Mère Ortie\n')
    tab.changes.push({ fileId: sheet, removed: false, parents: [`${ADV}/Personnages`] })

    const result = await tab.app.poll(LOCAL_ROOT_ID)

    expect(result.status === 'ok' && result.snapshot.preparation?.cards.get('mere ortie')).toMatchObject({ hasSheet: true })
    expect(tab.calls.reads).toEqual([sheet])
  })

  it('Supprimé: a trashed sheet leaves the cache and the snapshot', async () => {
    const tab = await syncedTab()
    const sheet = `${ADV}/Personnages/Grimm Forgeval.md`
    await rm(tab.at(sheet))
    tab.changes.push({ fileId: sheet, removed: true })

    const result = await tab.app.poll(LOCAL_ROOT_ID)

    expect(result.status === 'ok' && result.snapshot.preparation?.cards.get('grimm forgeval')).toMatchObject({ hasSheet: false })
    expect(await tab.cache.get(sheet)).toBeUndefined()
  })

  it('Réseau coupé: reports offline, keeps the cache and the token, and catches up at the next round', async () => {
    const tab = await syncedTab()
    const before = await tab.cache.list()
    const token = await tab.cache.getMeta(CHANGES_TOKEN_KEY)
    const offline = failingVault(new VaultError('offline', 'Failed to fetch'))
    const cut = createSessionApp({ outbox: createMemoryNoteOutbox(), auth: tab.auth, vault: offline, cache: tab.cache, state: createMemoryLocalState(), lock: createMemoryTabLock() })

    expect(await cut.poll(LOCAL_ROOT_ID)).toMatchObject({ status: 'error', kind: 'offline' })
    expect(await tab.cache.list()).toEqual(before)
    expect(await tab.cache.getMeta(CHANGES_TOKEN_KEY)).toBe(token)

    await writeFile(tab.at(PREP), '# Retour\n## Scène\n')
    tab.changes.push({ fileId: PREP, removed: false })
    expect(await tab.app.poll(LOCAL_ROOT_ID)).toMatchObject({ status: 'ok' })
  })

  it('Jeton de page refusé: syncs everything, then starts again from a new token', async () => {
    const tab = await syncedTab()
    await writeFile(tab.at(PREP), '# Pendant\n## Scène\n')
    tab.changes.expireTokens()

    expect(await tab.app.poll(LOCAL_ROOT_ID)).toMatchObject({ status: 'ok' })
    expect(tab.calls.reads).toEqual([PREP])
    expect(tab.changes.calls.startPageToken).toBe(1)

    tab.reset()
    expect(await tab.app.poll(LOCAL_ROOT_ID)).toEqual({ status: 'unchanged' })
    expect(tab.calls).toEqual({ listChildren: 0, reads: [] })
  })

  it('Sans jeton: syncs everything and takes a token, without rebuilding when nothing changed', async () => {
    const tab = await syncedTab()
    await tab.cache.setMeta(CHANGES_TOKEN_KEY, '')
    expect(await tab.app.poll(LOCAL_ROOT_ID)).toEqual({ status: 'unchanged' })
    expect(tab.calls.listChildren).toBeGreaterThan(0)
    expect(tab.calls.reads).toEqual([])
    expect(await tab.cache.getMeta(CHANGES_TOKEN_KEY)).toBeTruthy()
  })

  it('Jeton expiré: reports auth-expired and forgets the Google token', async () => {
    const tab = await syncedTab()
    const expired = failingVault(new VaultError('auth-expired'))
    const cut = createSessionApp({ outbox: createMemoryNoteOutbox(), auth: tab.auth, vault: expired, cache: tab.cache, state: createMemoryLocalState(), lock: createMemoryTabLock() })
    expect(await cut.poll(LOCAL_ROOT_ID)).toMatchObject({ status: 'error', kind: 'auth-expired' })
    expect(tab.auth.invalidate).not.toHaveBeenCalled()
  })

  it('never overlaps a sync: a refresh asked during one is skipped', async () => {
    const tab = await syncedTab()
    const syncing = tab.app.sync(LOCAL_ROOT_ID)
    expect(await tab.app.poll(LOCAL_ROOT_ID)).toEqual({ status: 'busy' })
    await syncing
    expect(await tab.app.poll(LOCAL_ROOT_ID)).toEqual({ status: 'unchanged' })
  })
  it('Recherche par nom: finds a card of the cache, then a sheet added, and no longer a sheet removed (story 2.4)', async () => {
    const tab = await syncedTab()
    const { snapshot } = await tab.app.sync(LOCAL_ROOT_ID)
    expect(snapshot.preparation?.searchNames('hélo')).toEqual([
      { key: 'heloise brume', name: 'Héloïse Brume', kind: 'pc', origin: { type: 'sheet', excerpt: [{ text: 'Prêtresse humaine, calme et têtue.' }] } },
    ])
    expect(snapshot.preparation?.searchNames('zeph')).toEqual([])

    const sheet = `${ADV}/Personnages/Zéphine Cordelâche.md`
    await writeFile(tab.at(sheet), '---\ntype: personnage\nrole: pnj\n---\n# Zéphine Cordelâche\n')
    tab.changes.push({ fileId: sheet, removed: false, parents: [`${ADV}/Personnages`] })
    const added = await tab.app.poll(LOCAL_ROOT_ID)
    expect(added.status === 'ok' && added.snapshot.preparation?.searchNames('ZÉPH')).toEqual([
      { key: 'zephine cordelache', name: 'Zéphine Cordelâche', kind: 'npc', origin: { type: 'sheet', excerpt: [] } },
    ])

    await rm(tab.at(sheet))
    tab.changes.push({ fileId: sheet, removed: true })
    const removed = await tab.app.poll(LOCAL_ROOT_ID)
    expect(removed.status === 'ok' && removed.snapshot.preparation?.searchNames('zeph')).toEqual([])
  })
})


describe('createSessionApp: each result shows its origin and excerpt (story 2.5)', () => {
  it('« ortie » from session 01: Mère Ortie, PNJ of the report of session 02, the first line of its callout', async () => {
    const app = appWith(localVaultReader(FIXTURE))
    await app.sync(LOCAL_ROOT_ID)
    const snapshot = await app.chooseSession(1)
    expect(snapshot.preparation?.sessionNumber).toBe(1)
    expect(snapshot.preparation?.searchNames('ortie')).toEqual([
      {
        key: 'mere ortie',
        name: 'Mère Ortie',
        kind: 'npc',
        origin: {
          type: 'session',
          sessionNumber: 2,
          sessionTitle: 'La crypte',
          file: 'report',
          excerpt: [{ text: 'Herboriste de Combe-Grise, qui a soigné le groupe.' }],
          otherSessions: 0,
        },
      },
    ])
    expect(snapshot.preparation?.cards.get('mere ortie')).toMatchObject({ hasSheet: false, sceneTitles: [] })
    // The panel of session 01 and the links of its text stay as they were.
    expect(snapshot.preparation?.entities.groups.flatMap((g) => g.entities.map((e) => e.key))).not.toContain('mere ortie')
    expect(snapshot.preparation?.resolveLink('Mère Ortie')).toBeNull()
  })
})

describe('createSessionApp: background refresh keeps the reading still (story 12)', () => {
  let dir = ''
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true })
    dir = ''
  })

  const SESSION_FOLDER = `${ADV}/Séances/02 - La crypte`
  const RENAMED = `${SESSION_FOLDER}/Préparation (copie).md`
  const SHEET = `${ADV}/Personnages/Grimm Forgeval.md`
  const KEY = currentSessionKey("La Crypte d'Essai")

  /** The example vault synced in a leading tab, on session 02 (kept on the device). */
  async function leadingTab() {
    dir = await mkdtemp(join(tmpdir(), 'vault-'))
    await cp(FIXTURE, dir, { recursive: true })
    const local = localVaultReader(dir)
    const changes = createMemoryVaultChanges()
    const state = createMemoryLocalState()
    const app = createSessionApp({
      outbox: createMemoryNoteOutbox(),
      auth: fakeAuth(async () => {}),
      vault: { ...local, startPageToken: changes.startPageToken, listChanges: changes.listChanges },
      cache: createMemoryFileCache(),
      state,
      lock: createMemoryTabLock(),
    })
    app.lead(() => undefined)
    const { snapshot } = await app.sync(LOCAL_ROOT_ID)
    const shown = snapshot.preparation
    if (!shown) throw new Error('session 02 missing from the example vault')
    expect(shown.sessionNumber).toBe(2)
    expect(state.get(KEY)).toBe('2')
    const at = (path: string) => join(dir, path)
    return {
      app,
      state,
      shown,
      at,
      /** Renames `Préparation.md` on the desktop, as Drive reports it. */
      async hidePreparation() {
        await rename(at(PREP), at(RENAMED))
        changes.push({ fileId: PREP, removed: true }, { fileId: RENAMED, removed: false, parents: [SESSION_FOLDER] })
      },
      /** Gives `Préparation.md` its name back. */
      async restorePreparation() {
        await rename(at(RENAMED), at(PREP))
        changes.push({ fileId: RENAMED, removed: true }, { fileId: PREP, removed: false, parents: [SESSION_FOLDER] })
      },
      /** Edits a sheet of the adventure, the preparation untouched. */
      async editSheet(text: string) {
        await writeFile(at(SHEET), text)
        changes.push({ fileId: SHEET, removed: false, parents: [`${ADV}/Personnages`] })
      },
      push: changes.push,
    }
  }

  it('Texte inchangé: a refresh that only edits a sheet gives a content equal to the one shown', async () => {
    const tab = await leadingTab()
    await tab.editSheet('---\ntype: personnage\nrole: pnj\nresume: Forgeron bourru.\n---\n# Grimm Forgeval\n')

    const result = await tab.app.poll(LOCAL_ROOT_ID)

    expect(result.status).toBe('ok')
    if (result.status !== 'ok' || !result.snapshot.preparation) throw new Error('no preparation after the refresh')
    expect(result.snapshot.preparation.sessionNumber).toBe(2)
    expect(sameContent(tab.shown.content, result.snapshot.preparation.content)).toBe(true)
  })

  it('Texte changé: a line added to a scene gives another content', async () => {
    const tab = await leadingTab()
    const text = await readFile(tab.at(PREP), 'utf8')
    await writeFile(tab.at(PREP), text.replace('## La porte scellée', 'Une ligne ajoutée.\n\n## La porte scellée'))
    tab.push({ fileId: PREP, removed: false, parents: [SESSION_FOLDER] })

    const result = await tab.app.poll(LOCAL_ROOT_ID)

    if (result.status !== 'ok' || !result.snapshot.preparation) throw new Error('no preparation after the refresh')
    expect(sameContent(tab.shown.content, result.snapshot.preparation.content)).toBe(false)
  })

  it('Absente une fois: unchanged, and the kept session is not written again', async () => {
    const tab = await leadingTab()
    const set = vi.spyOn(tab.state, 'set')
    await tab.hidePreparation()

    expect(await tab.app.poll(LOCAL_ROOT_ID)).toEqual({ status: 'unchanged' })
    expect(set).not.toHaveBeenCalled()
    expect(tab.state.get(KEY)).toBe('2')
  })

  it('Préparation sans déroulé une fois: unchanged as well', async () => {
    const tab = await leadingTab()
    await writeFile(tab.at(PREP), '---\ntype: preparation\n---\n')
    tab.push({ fileId: PREP, removed: false, parents: [SESSION_FOLDER] })

    expect(await tab.app.poll(LOCAL_ROOT_ID)).toEqual({ status: 'unchanged' })
  })

  it('Absente deux fois: the second refresh in a row opens the proposed session and says which one left', async () => {
    const tab = await leadingTab()
    await tab.hidePreparation()
    expect(await tab.app.poll(LOCAL_ROOT_ID)).toEqual({ status: 'unchanged' })
    await tab.editSheet('# Grimm Forgeval\n')

    const result = await tab.app.poll(LOCAL_ROOT_ID)

    expect(result).toMatchObject({ status: 'ok', snapshot: { preparation: { sessionNumber: 1 }, missingSession: 2 } })
    expect(tab.state.get(KEY)).toBe('1')
  })

  it('Retour: the session back at the next refresh shows the same content, with no notice', async () => {
    const tab = await leadingTab()
    await tab.hidePreparation()
    expect(await tab.app.poll(LOCAL_ROOT_ID)).toEqual({ status: 'unchanged' })
    await tab.restorePreparation()

    const result = await tab.app.poll(LOCAL_ROOT_ID)

    if (result.status !== 'ok' || !result.snapshot.preparation) throw new Error('no preparation after the refresh')
    expect(result.snapshot.preparation.sessionNumber).toBe(2)
    expect(result.snapshot.missingSession).toBeNull()
    expect(sameContent(tab.shown.content, result.snapshot.preparation.content)).toBe(true)
    expect(tab.state.get(KEY)).toBe('2')

    // Present again: a later absence is a first one.
    await tab.hidePreparation()
    expect(await tab.app.poll(LOCAL_ROOT_ID)).toEqual({ status: 'unchanged' })
  })

  it('Absente puis rien: the forced re-read after an absence counts as the second one', async () => {
    const tab = await leadingTab()
    await tab.hidePreparation()
    expect(await tab.app.poll(LOCAL_ROOT_ID)).toEqual({ status: 'unchanged' })

    // Drive reports nothing new: the snapshot is read again all the same.
    const result = await tab.app.poll(LOCAL_ROOT_ID)

    expect(result).toMatchObject({ status: 'ok', snapshot: { preparation: { sessionNumber: 1 }, missingSession: 2 } })
    // Then back to the usual: nothing changed, nothing rebuilt.
    expect(await tab.app.poll(LOCAL_ROOT_ID)).toEqual({ status: 'unchanged' })
  })

  it('Absences séparées par une synchro: the next absence after a sync that found the session is a first one', async () => {
    const tab = await leadingTab()
    await tab.hidePreparation()
    expect(await tab.app.poll(LOCAL_ROOT_ID)).toEqual({ status: 'unchanged' })
    await tab.restorePreparation()
    expect((await tab.app.sync(LOCAL_ROOT_ID)).snapshot.preparation?.sessionNumber).toBe(2)

    await tab.hidePreparation()
    expect(await tab.app.poll(LOCAL_ROOT_ID)).toEqual({ status: 'unchanged' })
  })

  it('Séance de remplacement: the session fixed after two absences gets its own first tolerance', async () => {
    const tab = await leadingTab()
    await tab.hidePreparation()
    expect(await tab.app.poll(LOCAL_ROOT_ID)).toEqual({ status: 'unchanged' })
    expect(await tab.app.poll(LOCAL_ROOT_ID)).toMatchObject({ status: 'ok', snapshot: { preparation: { sessionNumber: 1 } } })

    // Session 01, now fixed, leaves at the very next refresh: that is its first absence.
    const first = `${ADV}/Séances/01 - L'arrivée/Préparation.md`
    await rm(tab.at(first))
    tab.push({ fileId: first, removed: true })
    expect(await tab.app.poll(LOCAL_ROOT_ID)).toEqual({ status: 'unchanged' })
  })

  it("La synchro d'Allan ne tolère rien: a sync with the session missing opens the proposed one", async () => {
    const tab = await leadingTab()
    await tab.hidePreparation()

    const { snapshot } = await tab.app.sync(LOCAL_ROOT_ID)

    expect(snapshot).toMatchObject({ preparation: { sessionNumber: 1 }, missingSession: 2 })
  })
})

describe('createSessionApp: current session (AD-10)', () => {
  const PU = 'Aventures/Port Ulysse'
  /** A vault in memory: each path is a file, the folders come from the paths. */
  function memoryVault(paths: Record<string, string>) {
    const files = new Map(Object.entries(paths))
    const reader: VaultReader = {
      listChildren: async (id) => {
        const prefix = id === LOCAL_ROOT_ID ? '' : `${id}/`
        const names = new Map<string, boolean>()
        for (const path of files.keys()) {
          if (!path.startsWith(prefix)) continue
          const [name, ...rest] = path.slice(prefix.length).split('/')
          names.set(name, rest.length > 0)
        }
        return [...names].map(([name, isFolder]) => ({
          id: `${prefix}${name}`,
          name,
          isFolder,
          ...(isFolder ? {} : { checksum: String(files.get(`${prefix}${name}`)?.length) + (files.get(`${prefix}${name}`) ?? '') }),
        }))
      },
      readText: async (id) => files.get(id) ?? '',
    }
    return { reader, files }
  }
  const session = (n: number, report = false) => ({
    [`${PU}/Séances/0${n} - S${n}/Préparation.md`]: `# Partie ${n}\n## Scène ${n}\n`,
    ...(report ? { [`${PU}/Séances/0${n} - S${n}/Compte-rendu.md`]: 'fini' } : {}),
  })
  const ALLAN = { [`${PU}/Aventure.md`]: 'a', ...session(1), ...session(2), ...session(3), ...session(4), ...session(5, true) }
  /** A tab that asks to lead: it leads unless another tab holds the same lock. */
  const tab = (reader: VaultReader, state: LocalState, cache: FileCache, lock: TabLock = createMemoryTabLock()) => {
    const app = createSessionApp({ outbox: createMemoryNoteOutbox(), auth: fakeAuth(async () => {}), vault: { ...noVaultChanges(), ...reader }, cache, state, lock })
    app.lead(() => undefined)
    return app
  }
  const shown = (snapshot: { preparation: OpenedPreparation | null }) => snapshot.preparation?.sessionNumber

  it("Vault d'Allan: proposes and opens 05; the picker lists 05 to 01, 05 proposed and played", async () => {
    const { snapshot } = await tab(memoryVault(ALLAN).reader, createMemoryLocalState(), createMemoryFileCache()).sync(LOCAL_ROOT_ID)
    expect(shown(snapshot)).toBe(5)
    expect(snapshot.sessions.map((s) => [s.number, s.proposed, s.hasReport])).toEqual([
      [5, true, true],
      [4, false, false],
      [3, false, false],
      [2, false, false],
      [1, false, false],
    ])
  })

  it('Ticket: 05 played, 06 prepared: opens 06; choosing 05 opens it and keeps it after a reload', async () => {
    const { reader } = memoryVault({ ...ALLAN, ...session(6) })
    const store = createMemoryLocalStore()
    const cache = createMemoryFileCache()
    const app = tab(reader, store.tab(), cache)
    expect(shown((await app.sync(LOCAL_ROOT_ID)).snapshot)).toBe(6)

    expect(shown(await app.chooseSession(5))).toBe(5)
    expect(store.tab().get(currentSessionKey('Port Ulysse'))).toBe('5')

    const reloaded = tab(reader, store.tab(), cache)
    expect(shown(await reloaded.loadFromCache())).toBe(5)
    expect(shown((await reloaded.sync(LOCAL_ROOT_ID)).snapshot)).toBe(5)
  })

  it('Nouvelle préparation pendant la partie: 05 stays on screen, 06 shows in the picker', async () => {
    const vault = memoryVault(ALLAN)
    const changes = createMemoryVaultChanges()
    const app = createSessionApp({
      outbox: createMemoryNoteOutbox(),
      auth: fakeAuth(async () => {}),
      vault: { ...vault.reader, startPageToken: changes.startPageToken, listChanges: changes.listChanges },
      cache: createMemoryFileCache(),
      state: createMemoryLocalState(),
      lock: createMemoryTabLock(),
    })
    expect(shown((await app.sync(LOCAL_ROOT_ID)).snapshot)).toBe(5)

    // On the desktop: 05 gets no report yet, 06 is prepared.
    for (const [path, text] of Object.entries(session(6))) vault.files.set(path, text)
    changes.push({ fileId: `${PU}/Séances/06 - S6`, removed: false, parents: [`${PU}/Séances`] })
    const result = await app.poll(LOCAL_ROOT_ID)

    expect(result.status).toBe('ok')
    if (result.status !== 'ok') return
    expect(shown(result.snapshot)).toBe(5)
    expect(result.snapshot.sessions.map((s) => [s.number, s.proposed])).toContainEqual([6, true])
  })

  it('Séance conservée supprimée: opens the proposed session and says which one left', async () => {
    const vault = memoryVault({ ...ALLAN, ...session(6) })
    const state = createMemoryLocalState()
    state.set(currentSessionKey('Port Ulysse'), '6')
    const cache = createMemoryFileCache()
    const app = tab(vault.reader, state, cache)
    expect(shown((await app.sync(LOCAL_ROOT_ID)).snapshot)).toBe(6)

    for (const path of Object.keys(session(6))) vault.files.delete(path)
    const { snapshot } = await app.sync(LOCAL_ROOT_ID)
    expect(shown(snapshot)).toBe(5)
    expect(snapshot.missingSession).toBe(6)
    // The proposed session is kept: the notice does not come back after a reload.
    expect(state.get(currentSessionKey('Port Ulysse'))).toBe('5')
    expect(await tab(vault.reader, state, cache).loadFromCache()).toMatchObject({ missingSession: null })
    expect((await app.chooseSession(4)).missingSession).toBeNull()
  })

  it('Rechargement pendant la partie: the session fixed at the first sync is kept, a newer one waits in the picker', async () => {
    const vault = memoryVault(ALLAN)
    const cache = createMemoryFileCache()
    const store = createMemoryLocalStore()
    await tab(vault.reader, store.tab(), cache).sync(LOCAL_ROOT_ID)
    expect(store.tab().get(currentSessionKey('Port Ulysse'))).toBe('5')
    for (const [path, text] of Object.entries(session(6))) vault.files.set(path, text)

    const reloaded = tab(vault.reader, store.tab(), cache)
    expect(shown(await reloaded.loadFromCache())).toBe(5)
    const { snapshot } = await reloaded.sync(LOCAL_ROOT_ID)
    expect(shown(snapshot)).toBe(5)
    expect(snapshot.sessions.map((s) => [s.number, s.proposed])).toContainEqual([6, true])
  })

  it('Aucune préparation: no session to open, an empty picker', async () => {
    const { reader } = memoryVault({ [`${PU}/Aventure.md`]: 'a', [`${PU}/Séances/01 - S1/Journal.md`]: 'j' })
    const { snapshot } = await tab(reader, createMemoryLocalState(), createMemoryFileCache()).sync(LOCAL_ROOT_ID)
    expect(snapshot).toMatchObject({ cached: true, preparation: null, sessions: [], missingSession: null })
  })

  it('Onglet en lecture seule: changes what it shows without touching the kept session', async () => {
    const { reader } = memoryVault(ALLAN)
    const store = createMemoryLocalStore()
    const lock = createMemoryTabLock()
    const cache = createMemoryFileCache()
    const leader = tab(reader, store.tab(), cache, lock)
    await leader.sync(LOCAL_ROOT_ID)
    await leader.chooseSession(4)

    const follower = tab(reader, store.tab(), cache, lock)
    expect(follower.role()).toBe('follower')
    expect(shown(await follower.loadFromCache())).toBe(4)
    expect(shown(await follower.chooseSession(2))).toBe(2)
    expect(shown((await follower.sync(LOCAL_ROOT_ID)).snapshot)).toBe(2)
    expect(store.tab().get(currentSessionKey('Port Ulysse'))).toBe('4')
  })

  it('Promotion en meneur: the read-only tab keeps its session once the leader closes; a reload opens it', async () => {
    const { reader } = memoryVault(ALLAN)
    const store = createMemoryLocalStore()
    const lock = createMemoryTabLock()
    const cache = createMemoryFileCache()
    const leader = createSessionApp({ outbox: createMemoryNoteOutbox(), auth: fakeAuth(async () => {}), vault: { ...noVaultChanges(), ...reader }, cache, state: store.tab(), lock })
    const closeLeader = leader.lead(() => undefined)
    await leader.sync(LOCAL_ROOT_ID)
    await leader.chooseSession(4)

    const follower = tab(reader, store.tab(), cache, lock)
    expect(follower.role()).toBe('follower')
    expect(shown(await follower.loadFromCache())).toBe(4)
    expect(shown(await follower.chooseSession(5))).toBe(5)
    expect(store.tab().get(currentSessionKey('Port Ulysse'))).toBe('4')

    closeLeader()
    expect(follower.role()).toBe('leader')
    expect(store.tab().get(currentSessionKey('Port Ulysse'))).toBe('5')
    expect(shown(await tab(reader, store.tab(), cache).loadFromCache())).toBe(5)
  })

  it('Promotion en meneur sans séance fixée: nothing is written', async () => {
    const { reader } = memoryVault(ALLAN)
    const store = createMemoryLocalStore()
    const lock = createMemoryTabLock()
    const cache = createMemoryFileCache()
    const leader = createSessionApp({ outbox: createMemoryNoteOutbox(), auth: fakeAuth(async () => {}), vault: { ...noVaultChanges(), ...reader }, cache, state: store.tab(), lock })
    const closeLeader = leader.lead(() => undefined)
    await leader.sync(LOCAL_ROOT_ID)
    await leader.chooseSession(4)

    // The follower only shows what the device holds: nothing is fixed until a sync or a choice.
    const state = store.tab()
    const follower = tab(reader, state, cache, lock)
    expect(shown(await follower.loadFromCache())).toBe(4)
    const set = vi.spyOn(state, 'set')
    closeLeader()
    expect(follower.role()).toBe('leader')
    expect(store.tab().get(currentSessionKey('Port Ulysse'))).toBe('4')
    expect(set).not.toHaveBeenCalled()
  })

  it('Rôle en attente: a tab whose lock has not answered never writes the kept session', async () => {
    const { reader } = memoryVault(ALLAN)
    const state = createMemoryLocalState()
    state.set(currentSessionKey('Port Ulysse'), '3')
    const pending = createSessionApp({ outbox: createMemoryNoteOutbox(), auth: fakeAuth(async () => {}), vault: { ...noVaultChanges(), ...reader }, cache: createMemoryFileCache(), state, lock: createMemoryTabLock() })
    await pending.sync(LOCAL_ROOT_ID)
    expect(shown(await pending.chooseSession(2))).toBe(2)
    expect(state.get(currentSessionKey('Port Ulysse'))).toBe('3')
  })
})

describe('createSessionApp: a place lists its PNJ and its sessions (story 2.6)', () => {
  it('« combe »: Combe-Grise, Grimm Forgeval and the sessions 02 then 01, on the result and on the card', async () => {
    const app = appWith(localVaultReader(FIXTURE))
    const { snapshot } = await app.sync(LOCAL_ROOT_ID)
    const place = {
      npcs: [{ key: 'grimm forgeval', name: 'Grimm Forgeval' }],
      sessions: [
        { number: 2, title: 'La crypte' },
        { number: 1, title: "L'arrivée" },
      ],
    }
    expect(snapshot.preparation?.searchNames('combe')).toEqual([expect.objectContaining({ key: 'combe-grise', kind: 'place', place })])
    expect(snapshot.preparation?.cards.get('combe-grise')?.place).toEqual(place)
    expect(snapshot.preparation?.cards.get('grimm forgeval')?.place).toBeUndefined()
  })
})

describe('createSessionApp: « séance N » lists the PNJ and places of a session (story 2.7)', () => {
  it('« séance 2 » from session 01: names first, then session 02 with Mère Ortie, each name opening a card', async () => {
    const app = appWith(localVaultReader(FIXTURE))
    await app.sync(LOCAL_ROOT_ID)
    const snapshot = await app.chooseSession(1)
    const preparation = snapshot.preparation as OpenedPreparation
    expect(preparation.sessionNumber).toBe(1)
    const hits = preparation.search('séance 2')
    expect(hits).toEqual([expect.objectContaining({ kind: 'session', number: 2, title: 'La crypte' })])
    const [hit] = hits
    const names = hit.kind === 'session' ? hit.groups.flatMap((group) => group.entities.map((entity) => entity.name)) : []
    expect(names).toContain('Mère Ortie')
    expect(names).not.toContain('Héloïse Brume')
    expect(preparation.sessionCards.get(hit.key)).toEqual(expect.objectContaining({ number: 2, groups: hit.kind === 'session' ? hit.groups : [] }))
    // Every name of every session card opens a card of the panel.
    for (const card of preparation.sessionCards.values()) {
      for (const group of card.groups) for (const entity of group.entities) expect(preparation.cards.has(entity.key)).toBe(true)
    }
    // The names stay those of the name search; « séance 99 » finds nothing.
    expect(preparation.search('ortie')).toEqual(preparation.searchNames('ortie'))
    expect(preparation.search('séance 99')).toEqual([])
  })

  it('Rafraîchissement: a session added is found by the next search', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cof-seance-'))
    try {
      await cp(FIXTURE, dir, { recursive: true })
      const app = appWith(localVaultReader(dir))
      const first = await app.sync(LOCAL_ROOT_ID)
      expect(first.snapshot.preparation?.search('séance 3')).toEqual([])
      const folder = join(dir, ADV, 'Séances', '03 - Le retour')
      await cp(join(dir, ADV, 'Séances', '02 - La crypte', 'Compte-rendu.md'), join(folder, 'Compte-rendu.md'), { recursive: true })
      const second = await app.sync(LOCAL_ROOT_ID)
      expect(second.snapshot.preparation?.search('séance 3')).toEqual([expect.objectContaining({ kind: 'session', number: 3, title: 'Le retour' })])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('createSessionApp: choosing the adventure (story 3.10)', () => {
  const CRYPTE = "La Crypte d'Essai"
  const PUITS = 'Le Puits Oublié'
  /** A tab on the example vault, over a storage and a lock shared with the other tabs; it asks to lead. */
  const adventureTab = (state: LocalState, cache: FileCache, lock: TabLock, reader: VaultReader = localVaultReader(FIXTURE)) => {
    const app = createSessionApp({ outbox: createMemoryNoteOutbox(), auth: fakeAuth(async () => {}), vault: { ...noVaultChanges(), ...reader }, cache, state, lock })
    app.lead(() => undefined)
    return app
  }
  const names = (hits: object[]) => hits.map((hit) => ('name' in hit ? hit.name : null))

  it('two adventures, none kept: the first opens, the home lists both, without diagnostic', async () => {
    const { snapshot } = await adventureTab(createMemoryLocalState(), createMemoryFileCache(), createMemoryTabLock()).sync(LOCAL_ROOT_ID)
    expect(snapshot.home).toMatchObject({ adventure: CRYPTE, adventures: [CRYPTE, PUITS] })
    expect(snapshot.home).not.toHaveProperty('missingAdventure')
    expect(snapshot.diagnostics).toEqual([])
    expect(snapshot.preparation?.search('ombeline')).toEqual([])
  })

  it('Choix réussi: B opens (home, sessions, Ctrl+K), is kept, and a reload opens it again', async () => {
    const store = createMemoryLocalStore()
    const cache = createMemoryFileCache()
    const lock = createMemoryTabLock()
    const app = adventureTab(store.tab(), cache, lock)
    await app.sync(LOCAL_ROOT_ID)
    // The rule of the grimoire is found in both adventures.
    expect(names((await app.loadFromCache()).preparation!.search('attaque surprise'))).toContain('Attaque surprise')

    const result = await app.chooseAdventure(LOCAL_ROOT_ID, PUITS)
    expect(result).toMatchObject({ status: 'ok' })
    const snapshot = result!.snapshot
    expect(snapshot.home).toMatchObject({ adventure: PUITS, adventures: [CRYPTE, PUITS], lastEvent: [expect.anything()] })
    expect(snapshot.sessions.map((s) => [s.number, s.title])).toEqual([[1, 'La descente']])
    expect(snapshot.preparation).toMatchObject({ adventure: PUITS, sessionNumber: 1 })
    expect(names(snapshot.preparation!.search('ombeline'))).toEqual(['Ombeline'])
    expect(names(snapshot.preparation!.search('attaque surprise'))).toContain('Attaque surprise')
    // Nothing of the other adventure is found nor resolved.
    expect(snapshot.preparation!.search('lysandre')).toEqual([])
    expect(snapshot.preparation!.resolveLink('Grimm Forgeval')).toBeNull()
    expect(store.tab().get(CHOSEN_ADVENTURE)).toBe(PUITS)

    const reloaded = adventureTab(store.tab(), cache, createMemoryTabLock())
    expect((await reloaded.loadFromCache()).home?.adventure).toBe(PUITS)
    expect((await reloaded.sync(LOCAL_ROOT_ID)).snapshot.home?.adventure).toBe(PUITS)
  })

  it('Choix en échec: A stays shown and kept, the cache is unchanged, with the sync error', async () => {
    const state = createMemoryLocalState()
    const cache = createMemoryFileCache()
    const reader = localVaultReader(FIXTURE)
    let fail = false
    const flaky: VaultReader = {
      listChildren: (id) => reader.listChildren(id),
      readText: async (id) => {
        if (fail) throw new VaultError('rate-limited', 'trop de requêtes')
        return reader.readText(id)
      },
    }
    const app = adventureTab(state, cache, createMemoryTabLock(), flaky)
    await app.sync(LOCAL_ROOT_ID)
    const before = await cache.list()
    fail = true

    const result = await app.chooseAdventure(LOCAL_ROOT_ID, PUITS)
    expect(result).toMatchObject({ status: 'error', kind: 'rate-limited', snapshot: { home: { adventure: CRYPTE } } })
    expect(state.get(CHOSEN_ADVENTURE)).toBeNull()
    expect(await cache.list()).toEqual(before)
  })

  it('Gardée disparue: the first adventure opens and becomes the kept one; the message lasts until the next full sync', async () => {
    const state = createMemoryLocalState()
    state.set(CHOSEN_ADVENTURE, 'Disparue')
    const app = adventureTab(state, createMemoryFileCache(), createMemoryTabLock())
    const { snapshot } = await app.sync(LOCAL_ROOT_ID)
    expect(snapshot.home).toMatchObject({ adventure: CRYPTE, missingAdventure: 'Disparue' })
    expect(state.get(CHOSEN_ADVENTURE)).toBe(CRYPTE)
    expect((await app.loadFromCache()).home).toMatchObject({ missingAdventure: 'Disparue' })

    const next = (await app.sync(LOCAL_ROOT_ID)).snapshot
    expect(next.home?.adventure).toBe(CRYPTE)
    expect(next.home).not.toHaveProperty('missingAdventure')
  })

  it('Retour: A, session 01 fixed and a scene played → B → A: A reopens on 01, with the same scene', async () => {
    const state = createMemoryLocalState()
    const app = adventureTab(state, createMemoryFileCache(), createMemoryTabLock())
    await app.sync(LOCAL_ROOT_ID)
    const first = (await app.chooseSession(1)).preparation!
    const session = { adventure: first.adventure, sessionNumber: 1, parts: first.content.parts, journal: first.journal }
    const played = playing(app.playScene(session, 2)!)
    expect(played).not.toBeNull()

    const inB = await app.chooseAdventure(LOCAL_ROOT_ID, PUITS)
    expect(inB?.snapshot.preparation?.adventure).toBe(PUITS)
    const back = (await app.chooseAdventure(LOCAL_ROOT_ID, CRYPTE))!.snapshot.preparation!
    expect(back).toMatchObject({ adventure: CRYPTE, sessionNumber: 1 })
    expect(playing(app.playingScene({ ...session, journal: back.journal }))).toEqual(played)
    expect(state.get(currentSessionKey(CRYPTE))).toBe('1')
  })

  it('a tab that does not lead changes nothing', async () => {
    const store = createMemoryLocalStore()
    const cache = createMemoryFileCache()
    const lock = createMemoryTabLock()
    await adventureTab(store.tab(), cache, lock).sync(LOCAL_ROOT_ID)
    const before = await cache.list()
    const second = adventureTab(store.tab(), cache, lock)
    expect(second.role()).not.toBe('leader')

    expect(await second.chooseAdventure(LOCAL_ROOT_ID, PUITS)).toBeNull()
    expect(store.tab().get(CHOSEN_ADVENTURE)).toBeNull()
    expect(await cache.list()).toEqual(before)
  })
})
