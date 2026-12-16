import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LOCAL_ROOT_ID, localVaultReader } from '../adapters/local/localVaultReader'
import { localVaultWriter } from '../adapters/local/localVaultWriter'
import { createMemoryFileCache } from '../adapters/memory/memoryFileCache'
import { createMemoryLocalState, createMemoryLocalStore } from '../adapters/memory/memoryLocalState'
import { createMemoryNoteOutbox } from '../adapters/memory/memoryNoteOutbox'
import { createMemoryTabLock } from '../adapters/memory/memoryTabLock'
import { noVaultChanges } from '../adapters/memory/memoryVaultChanges'
import type { SceneRef } from '../domain/scenes'
import { LEAD_LOCK, NOTE_SEND_ABANDONED, SESSION_FOLDERS_KEY, type AuthSession, type LocalState, type NoteOutbox, type TabLock, type VaultWriter } from '../ports'
import { createSessionApp, freezeNote, type FrozenNote, type NoteSession, type TabRole } from './session'

// The outbox seen from the session app (story 3.4): what Enter keeps, and what sends it.

const FIXTURE = fileURLToPath(new URL('../../fixtures/vault-exemple', import.meta.url))
const ADV = "Aventures/La Crypte d'Essai/Séances"
const JOURNAL_02 = `${ADV}/02 - La crypte/Journal.md`
const JOURNAL_01 = `${ADV}/01 - L'arrivée/Journal.md`
const SESSION_02: NoteSession = { adventure: "La Crypte d'Essai", sessionNumber: 2, sessionFolder: '02 - La crypte' }
const SESSION_01: NoteSession = { adventure: "La Crypte d'Essai", sessionNumber: 1, sessionFolder: "01 - L'arrivée" }
const SCENE: SceneRef = { key: { part: 1, scene: 2, title: 'La porte scellée' }, number: 2, partTitle: "L'approche" }
const NOW = new Date(2026, 11, 13, 21, 4)
const auth: AuthSession = { getToken: async () => 't', signIn: async () => {}, isSignedIn: () => true, invalidate: () => {} }

let dir = ''
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'vault-outbox-'))
  await cp(FIXTURE, dir, { recursive: true })
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

const read = (path: string) => readFile(join(dir, path), 'utf8')
const note = (text = 'Ils fuient', session = SESSION_02): FrozenNote => freezeNote({ session, scene: SCENE, text, now: NOW })
const lineOf = (n: FrozenNote) => `- 21:04 · La porte scellée · ${n.text} ^${n.id}\n`
const ids = async (outbox: NoteOutbox) => (await outbox.list()).map((n) => n.id)

async function files(): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) out.set(relative(dir, join(entry.parentPath, entry.name)), await readFile(join(entry.parentPath, entry.name), 'utf8'))
  }
  return out
}

/** Lets the sends started in the background run to their end, for up to 5 s. */
async function until(done: () => Promise<boolean>) {
  const end = Date.now() + 5_000
  while (!(await done())) {
    if (Date.now() > end) throw new Error('never happened')
    await new Promise((resolve) => setImmediate(resolve))
  }
}

const spyWriter = () => {
  const real = localVaultWriter(dir)
  return { createText: vi.fn(real.createText), writeText: vi.fn(real.writeText), markJournal: vi.fn(real.markJournal) }
}

interface AppOptions {
  outbox?: NoteOutbox
  writer?: VaultWriter | null
  online?: () => boolean
  lock?: TabLock
  /** Asks to lead right away (default). */
  lead?: boolean
  /** The local state of the device; a new one by default. */
  state?: LocalState
}

async function appWith({
  outbox = createMemoryNoteOutbox(),
  writer = spyWriter(),
  online = () => true,
  lock = createMemoryTabLock(),
  lead = true,
  state = createMemoryLocalState(),
}: AppOptions = {}) {
  const cache = createMemoryFileCache()
  await cache.setRootId(LOCAL_ROOT_ID)
  const vault = { ...noVaultChanges(), ...localVaultReader(dir) }
  const app = createSessionApp({ auth, vault, writer: writer ?? undefined, outbox, cache, state, lock, isOnline: online })
  const roles: TabRole[] = []
  const release = lead ? app.lead((role) => roles.push(role)) : () => {}
  return { app, outbox, roles, release, cache }
}

describe('SessionApp.addNote: the note is kept before any send', () => {
  it('En ligne: queued, then saved once read back; the outbox is empty again', async () => {
    const before = await read(JOURNAL_02)
    const { app, outbox } = await appWith()
    const n = note()
    const added = await app.addNote(n)
    expect(added.status).toBe('queued')
    if (added.status !== 'queued') return
    expect(await added.result).toEqual({ status: 'saved' })
    expect(await read(JOURNAL_02)).toBe(before + lineOf(n))
    expect(await ids(outbox)).toEqual([])
  })

  it('keeps the note in the outbox before calling Drive, and asks once that the storage be kept', async () => {
    const outbox = createMemoryNoteOutbox()
    const persist = vi.spyOn(outbox, 'persist')
    const writer = spyWriter()
    const { app } = await appWith({ outbox, writer })
    let keptBeforeWrite: string[] = []
    writer.writeText.mockImplementationOnce(async (id, text) => {
      keptBeforeWrite = await ids(outbox)
      await localVaultWriter(dir).writeText(id, text)
    })
    const [a, b] = [note('Un'), note('Deux')]
    const added = await app.addNote(a)
    if (added.status === 'queued') await added.result
    expect(keptBeforeWrite).toEqual([a.id])
    const second = await app.addNote(b)
    expect(persist).toHaveBeenCalledTimes(1)
    // The second note is still being written: the vault is removed only once it is done.
    if (second.status === 'queued') await second.result
  })

  it('Hors ligne: queued and waiting for the network, nothing written', async () => {
    const before = await files()
    const writer = spyWriter()
    const { app, outbox } = await appWith({ writer, online: () => false })
    const n = note()
    const added = await app.addNote(n)
    if (added.status !== 'queued') throw new Error('not queued')
    expect(await added.result).toEqual({ status: 'pending', kind: 'offline' })
    expect(await ids(outbox)).toEqual([n.id])
    expect(writer.writeText).not.toHaveBeenCalled()
    expect(await files()).toEqual(before)
  })

  it('Stockage indisponible: failed, nothing kept nor written', async () => {
    const outbox = createMemoryNoteOutbox()
    vi.spyOn(outbox, 'add').mockRejectedValueOnce(new Error('QuotaExceededError'))
    const writer = spyWriter()
    const { app } = await appWith({ outbox, writer })
    expect(await app.addNote(note())).toEqual({ status: 'failed', kind: 'storage', detail: 'Error: QuotaExceededError' })
    expect(writer.writeText).not.toHaveBeenCalled()
  })

  it.each([
    ['a follower', { lock: 'held' }],
    ['a tab whose role is unknown', { lead: false }],
    ['a tab without a writer', { writer: null }],
  ] as const)('refuses %s: nothing kept, nothing written', async (_name, options) => {
    const before = await files()
    const lock = createMemoryTabLock()
    if ('lock' in options) lock.acquire(LEAD_LOCK, { onLead: () => {}, onWait: () => {} })
    const outbox = createMemoryNoteOutbox()
    const { app } = await appWith({ outbox, lock, lead: !('lead' in options), writer: 'writer' in options ? null : spyWriter() })
    expect(await app.addNote(note())).toEqual({ status: 'failed', kind: 'forbidden' })
    expect(await ids(outbox)).toEqual([])
    expect(await files()).toEqual(before)
  })

  it('writes each note into its own session, not the one open when sent', async () => {
    const { app } = await appWith()
    const n = note('Avant', SESSION_01)
    await app.chooseSession(2)
    const added = await app.addNote(n)
    if (added.status === 'queued') expect(await added.result).toEqual({ status: 'saved' })
    expect(await read(JOURNAL_01)).toContain(`^${n.id}`)
    expect(await read(JOURNAL_02)).not.toContain(n.id)
  })

  it('keeps every note of a quick series, in order, each once', async () => {
    const before = await read(JOURNAL_02)
    const { app, outbox } = await appWith()
    const notes = ['Un', 'Deux', 'Trois'].map((text) => note(text))
    const added = await Promise.all(notes.map((n) => app.addNote(n)))
    const results = await Promise.all(added.map((a) => (a.status === 'queued' ? a.result : a)))
    expect(results).toEqual(Array(3).fill({ status: 'saved' }))
    expect(await read(JOURNAL_02)).toBe(before + notes.map(lineOf).join(''))
    expect(await ids(outbox)).toEqual([])
  })
})

describe('SessionApp: what sends the outbox', () => {
  /** An outbox holding three notes taken offline by an app before, as after a reload. */
  async function leftOffline() {
    const outbox = createMemoryNoteOutbox()
    const { app, release } = await appWith({ outbox, online: () => false })
    const notes = ['Un', 'Deux', 'Trois'].map((text) => note(text))
    for (const n of notes) await app.addNote(n)
    release()
    expect(await ids(outbox)).toEqual(notes.map((n) => n.id))
    return { outbox, notes }
  }

  it('the network back: a new app on the same outbox adds three lines, in order, each once', async () => {
    const before = await read(JOURNAL_02)
    const { outbox, notes } = await leftOffline()
    let online = false
    const { app } = await appWith({ outbox, online: () => online })
    online = true
    await app.sendNotes()
    await app.sendNotes()
    expect(await read(JOURNAL_02)).toBe(before + notes.map(lineOf).join(''))
    expect(await ids(outbox)).toEqual([])
  })

  it('taking the lead sends what the tab before left', async () => {
    const before = await read(JOURNAL_02)
    const { outbox, notes } = await leftOffline()
    const lock = createMemoryTabLock()
    const first = await appWith({ outbox: createMemoryNoteOutbox(), lock })
    const writer = spyWriter()
    const second = await appWith({ outbox, lock, writer })
    expect(second.roles).toEqual(['follower'])
    await second.app.sendNotes()
    expect(writer.writeText).not.toHaveBeenCalled()
    first.release()
    expect(second.roles).toEqual(['follower', 'leader'])
    await until(async () => (await ids(outbox)).length === 0)
    expect(await read(JOURNAL_02)).toBe(before + notes.map(lineOf).join(''))
  })

  it.each(['sync', 'poll'] as const)('each %s sends the outbox', async (refresh) => {
    const { outbox, notes } = await leftOffline()
    let online = false
    const { app } = await appWith({ outbox, online: () => online })
    online = true
    await app[refresh](LOCAL_ROOT_ID)
    await until(async () => (await ids(outbox)).length === 0)
    for (const n of notes) expect(await read(JOURNAL_02)).toContain(`^${n.id}`)
  })

  it('each note taken sends the notes waiting before it too', async () => {
    const { outbox, notes } = await leftOffline()
    let online = false
    const { app } = await appWith({ outbox, online: () => online })
    online = true
    const n = note('Quatre')
    const added = await app.addNote(n)
    if (added.status === 'queued') expect(await added.result).toEqual({ status: 'saved' })
    expect((await read(JOURNAL_02)).endsWith([...notes, n].map(lineOf).join(''))).toBe(true)
    expect(await ids(outbox)).toEqual([])
  })
})

describe('SessionApp.chooseAdventure: no waiting note is lost nor moved (story 3.10)', () => {
  it('Notes en attente: two notes of A, then B: each goes once to the journal of its session of A, none to B', async () => {
    const outbox = createMemoryNoteOutbox()
    let online = false
    const { app } = await appWith({ outbox, online: () => online })
    await app.sync(LOCAL_ROOT_ID)
    const before02 = await read(JOURNAL_02)
    const n02 = note('Dans la crypte')
    const n01 = note('Au village', SESSION_01)
    for (const n of [n02, n01]) await app.addNote(n)
    expect(await ids(outbox)).toEqual([n02.id, n01.id])

    online = true
    const result = await app.chooseAdventure(LOCAL_ROOT_ID, 'Le Puits Oublié')
    expect(result?.snapshot.home?.adventure).toBe('Le Puits Oublié')
    await until(async () => (await ids(outbox)).length === 0)
    await app.sendNotes()

    expect(await read(JOURNAL_02)).toBe(before02 + lineOf(n02))
    expect(await read(JOURNAL_01)).toContain(`· Au village ^${n01.id}`)
    expect((await read(JOURNAL_01)).split(n01.id)).toHaveLength(2)
    expect([...(await files()).keys()].filter((path) => path.startsWith('Aventures/Le Puits Oublié') && path.endsWith('Journal.md'))).toEqual([])
  })
})

describe('SessionApp.notes: the outbox seen by the status line (story 3.15)', () => {
  it('counts the waiting notes and the age of the oldest, and tells each change', async () => {
    let online = false
    const { app, outbox } = await appWith({ online: () => online })
    expect(await app.notes.pending()).toEqual({ count: 0, oldestQueuedAt: null })
    const heard = vi.fn()
    app.notes.subscribe(heard)
    const before = Date.now()
    const added = await app.addNote(note('Un'))
    expect(heard).toHaveBeenCalled()
    if (added.status === 'queued') await added.result
    await app.addNote(note('Deux'))
    const pending = await app.notes.pending()
    expect(pending.count).toBe(2)
    expect(pending.oldestQueuedAt).toBe(Math.min(...(await outbox.list()).map((n) => n.queuedAt)))
    expect(pending.oldestQueuedAt).toBeGreaterThanOrEqual(before)

    heard.mockClear()
    online = true
    await app.sendNotes()
    expect(heard).toHaveBeenCalled()
    expect(await app.notes.pending()).toEqual({ count: 0, oldestQueuedAt: null })
  })

  it('File illisible: an outbox that cannot be read says so, and counts no note; File relue: the next read counts again', async () => {
    const outbox = createMemoryNoteOutbox()
    const list = vi.spyOn(outbox, 'list').mockRejectedValue(new Error('IndexedDB'))
    const { app } = await appWith({ outbox, online: () => false })
    expect(await app.notes.pending()).toEqual({ count: 0, oldestQueuedAt: null, unreadable: true })
    list.mockRestore()
    await app.addNote(note())
    expect(await app.notes.pending()).toMatchObject({ count: 1 })
    expect((await app.notes.pending()).unreadable).toBeUndefined()
  })

  it('Note non gardée: a note the outbox refuses is failed, and the status line hears it', async () => {
    const outbox = createMemoryNoteOutbox()
    vi.spyOn(outbox, 'add').mockRejectedValue(new Error('QuotaExceeded'))
    const { app } = await appWith({ outbox, online: () => false })
    const heard = vi.fn()
    app.notes.subscribe(heard)
    expect(await app.addNote(note())).toMatchObject({ status: 'failed', kind: 'storage' })
    expect(heard).toHaveBeenCalled()
    expect(await app.notes.pending()).toEqual({ count: 0, oldestQueuedAt: null })
  })

  it('Notes relues pendant la garde: a note read back but kept on the device is not counted; one not read back is', async () => {
    let online = true
    const state = createMemoryLocalState()
    // A write was aborted just now: the notes read back stay on the device for 2 min.
    state.set(NOTE_SEND_ABANDONED, String(Date.now()))
    const { app, outbox } = await appWith({ state, online: () => online })
    const kept = note('Relue')
    const added = await app.addNote(kept)
    if (added.status !== 'queued') throw new Error('not queued')
    expect(await added.result).toEqual({ status: 'saved' })
    expect(await ids(outbox)).toEqual([kept.id])
    expect(await app.notes.pending()).toEqual({ count: 0, oldestQueuedAt: null })

    online = false
    const waiting = note('Pas relue')
    await app.addNote(waiting)
    const pending = await app.notes.pending()
    expect(pending.count).toBe(1)
    expect(pending.oldestQueuedAt).toBe((await outbox.list()).find((n) => n.id === waiting.id)!.queuedAt)
  })

  it('Barre rattrapée: arrived resolves once a later pass reads the note back', async () => {
    let online = false
    const { app } = await appWith({ online: () => online })
    const n = note()
    const added = await app.addNote(n)
    if (added.status !== 'queued') throw new Error('not queued')
    expect(await added.result).toEqual({ status: 'pending', kind: 'offline' })
    let arrived = false
    void app.notes.arrived(n.id).then(() => (arrived = true))
    await new Promise((resolve) => setImmediate(resolve))
    expect(arrived).toBe(false)
    online = true
    await app.sendNotes()
    await until(async () => arrived)
  })

  it.each(['granted', 'refused', 'unsupported'] as const)('keeps the answer %s to the request to keep the outbox, null before', async (answer) => {
    const { app } = await appWith({ outbox: createMemoryNoteOutbox([], answer), online: () => false })
    expect(app.notes.storage()).toBeNull()
    const heard = vi.fn()
    app.notes.subscribe(heard)
    await app.addNote(note())
    await until(async () => app.notes.storage() !== null)
    expect(app.notes.storage()).toBe(answer)
    expect(heard).toHaveBeenCalled()
  })

  it('a request that throws counts as unsupported, and is not asked again', async () => {
    const outbox = createMemoryNoteOutbox()
    const persist = vi.spyOn(outbox, 'persist').mockRejectedValue(new Error('SecurityError'))
    const { app } = await appWith({ outbox, online: () => false })
    await app.addNote(note('Un'))
    await app.addNote(note('Deux'))
    await until(async () => app.notes.storage() !== null)
    expect(app.notes.storage()).toBe('unsupported')
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('Refus puis rechargement: the answer kept on the device is read at start-up, without asking again', async () => {
    const store = createMemoryLocalStore()
    const outbox = createMemoryNoteOutbox([], 'refused')
    const first = await appWith({ outbox, state: store.tab(), online: () => false })
    await first.app.addNote(note())
    await until(async () => first.app.notes.storage() !== null)
    expect(first.app.notes.answeredHere()).toBe(true)
    first.release()

    const persist = vi.spyOn(outbox, 'persist')
    const { app } = await appWith({ outbox, state: store.tab(), online: () => false })
    expect(app.notes.storage()).toBe('refused')
    expect(app.notes.answeredHere()).toBe(false)
    expect(persist).not.toHaveBeenCalled()
  })

  it('a device that cannot keep the answer still has it in this tab, and none after a reload', async () => {
    const state = createMemoryLocalState()
    vi.spyOn(state, 'set').mockImplementation(() => {
      throw new Error('QuotaExceeded')
    })
    const { app } = await appWith({ outbox: createMemoryNoteOutbox([], 'refused'), state, online: () => false })
    await app.addNote(note())
    await until(async () => app.notes.storage() !== null)
    expect(app.notes.storage()).toBe('refused')
    const reloaded = await appWith({ state, online: () => false, lead: false })
    expect(reloaded.app.notes.storage()).toBeNull()
  })

  it('never asks at start-up, only at the first note', async () => {
    const outbox = createMemoryNoteOutbox()
    const persist = vi.spyOn(outbox, 'persist')
    const { app } = await appWith({ outbox })
    await app.sync(LOCAL_ROOT_ID)
    expect(persist).not.toHaveBeenCalled()
    expect(app.notes.storage()).toBeNull()
  })
})

describe('SessionApp: the note fixes the ID of its session folder (AD-9, R14, C5)', () => {
  it('the session opened gives the ID of its folder; the note taken there keeps it and reaches its journal', async () => {
    const before = await read(JOURNAL_02)
    let online = false
    const { app, outbox } = await appWith({ online: () => online })
    const synced = await app.sync(LOCAL_ROOT_ID)
    if (synced.status !== 'ok') throw new Error('sync failed')
    const preparation = synced.snapshot.preparation!
    // The local vault's IDs are paths.
    expect(preparation.sessionFolderId).toBe(`${ADV}/02 - La crypte`)
    const n = freezeNote({ session: preparation, scene: SCENE, text: 'Par son dossier', now: NOW })
    await app.addNote(n)
    expect((await outbox.list())[0].session).toEqual({ ...SESSION_02, sessionFolderId: `${ADV}/02 - La crypte` })
    online = true
    await app.sendNotes()
    expect(await read(JOURNAL_02)).toBe(before + lineOf(n))
    expect(await ids(outbox)).toEqual([])
  })

  it('Note ancienne: a cache of an older version has no folder ID; the note goes by its names, once', async () => {
    const before = await read(JOURNAL_02)
    let online = false
    const { app, outbox, cache } = await appWith({ online: () => online })
    await app.sync(LOCAL_ROOT_ID)
    await cache.setMeta(SESSION_FOLDERS_KEY, 'pas du JSON')
    const shown = await app.loadFromCache()
    expect(shown.preparation).not.toHaveProperty('sessionFolderId')
    const n = freezeNote({ session: shown.preparation!, scene: SCENE, text: 'Par son nom', now: NOW })
    expect(n.session).toEqual(SESSION_02)
    await app.addNote(n)
    online = true
    await app.sendNotes()
    expect(await read(JOURNAL_02)).toBe(before + lineOf(n))
    expect(await ids(outbox)).toEqual([])
  })
})
