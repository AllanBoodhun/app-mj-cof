import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LOCAL_ROOT_ID, localVaultReader } from '../adapters/local/localVaultReader'
import { localVaultWriter } from '../adapters/local/localVaultWriter'
import { createMemoryFileCache } from '../adapters/memory/memoryFileCache'
import { createMemoryLocalState } from '../adapters/memory/memoryLocalState'
import { createMemoryNoteOutbox } from '../adapters/memory/memoryNoteOutbox'
import { createMemoryTabLock } from '../adapters/memory/memoryTabLock'
import { noVaultChanges } from '../adapters/memory/memoryVaultChanges'
import type { SceneRef } from '../domain/scenes'
import { LEAD_LOCK, type AuthSession, type NoteOutbox, type TabLock, type VaultWriter } from '../ports'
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
}

async function appWith({ outbox = createMemoryNoteOutbox(), writer = spyWriter(), online = () => true, lock = createMemoryTabLock(), lead = true }: AppOptions = {}) {
  const cache = createMemoryFileCache()
  await cache.setRootId(LOCAL_ROOT_ID)
  const vault = { ...noVaultChanges(), ...localVaultReader(dir) }
  const app = createSessionApp({ auth, vault, writer: writer ?? undefined, outbox, cache, state: createMemoryLocalState(), lock, isOnline: online })
  const roles: TabRole[] = []
  const release = lead ? app.lead((role) => roles.push(role)) : () => {}
  return { app, outbox, roles, release }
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
    await app.addNote(b)
    expect(persist).toHaveBeenCalledTimes(1)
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
