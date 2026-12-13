import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LOCAL_ROOT_ID, localVaultReader } from '../adapters/local/localVaultReader'
import { localVaultWriter } from '../adapters/local/localVaultWriter'
import { createMemoryFileCache } from '../adapters/memory/memoryFileCache'
import { createMemoryLocalState } from '../adapters/memory/memoryLocalState'
import { createMemoryTabLock } from '../adapters/memory/memoryTabLock'
import { noVaultChanges } from '../adapters/memory/memoryVaultChanges'
import type { SceneRef } from '../domain/scenes'
import { LEAD_LOCK, VaultError, type AuthSession, type VaultEntry, type VaultErrorKind, type VaultReader, type VaultWriter } from '../ports'
import { addNote, freezeNote, type FrozenNote, type NoteSession } from './notes'
import { createSessionApp, NOTE_SEND_TIMEOUT_MS, type TabRole } from './session'

const FIXTURE = fileURLToPath(new URL('../../fixtures/vault-exemple', import.meta.url))
const ADV = "Aventures/La Crypte d'Essai/Séances"
const JOURNAL_02 = `${ADV}/02 - La crypte/Journal.md`
const JOURNAL_01 = `${ADV}/01 - L'arrivée/Journal.md`
const SESSION_02: NoteSession = { adventure: "La Crypte d'Essai", sessionNumber: 2, sessionFolder: '02 - La crypte' }
const SESSION_01: NoteSession = { adventure: "La Crypte d'Essai", sessionNumber: 1, sessionFolder: "01 - L'arrivée" }
const SCENE: SceneRef = { key: { part: 1, scene: 2, title: 'La porte scellée' }, number: 2, partTitle: "L'approche" }
const NOW = new Date(2026, 11, 13, 21, 4)

let dir = ''
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'vault-notes-'))
  await cp(FIXTURE, dir, { recursive: true })
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

const read = (path: string) => readFile(join(dir, path), 'utf8')

/** Every file of the copy, by path: the whole vault before and after. */
async function files(): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue
    const path = join(entry.parentPath, entry.name)
    out.set(relative(dir, path), await readFile(path, 'utf8'))
  }
  return out
}

const deps = (vault: VaultReader = localVaultReader(dir), writer: VaultWriter = localVaultWriter(dir)) => ({
  vault,
  writer,
  rootId: LOCAL_ROOT_ID,
})

describe('freezeNote', () => {
  it('fixes ID, local time, plain scene title and one-line text', () => {
    const note = freezeNote({ session: SESSION_02, scene: SCENE, text: 'Ils fuient', now: NOW })
    expect(note).toEqual({
      id: expect.stringMatching(/^n[0-9a-z]{6}$/),
      session: SESSION_02,
      time: '21:04',
      scene: 'La porte scellée',
      text: 'Ils fuient',
    })
    expect(freezeNote({ session: SESSION_02, scene: SCENE, text: 'x', now: NOW }).id).not.toBe(note.id)
  })

  it('fixes its session: a later change of the given object does not move it', () => {
    const session = { ...SESSION_02 }
    const note = freezeNote({ session, scene: SCENE, text: 'x', now: NOW })
    session.sessionFolder = "01 - L'arrivée"
    expect(note.session).toEqual(SESSION_02)
  })

  it('writes (hors scène) without a scene, and cleans title and text', () => {
    expect(freezeNote({ session: SESSION_02, scene: null, text: 'a\nb', now: NOW })).toMatchObject({ scene: '(hors scène)', text: 'a b' })
    const scene = { ...SCENE, key: { ...SCENE.key, title: 'Avant · après' } }
    expect(freezeNote({ session: SESSION_02, scene, text: 'x', now: NOW }).scene).toBe('Avant – après')
  })
})

describe('addNote', () => {
  it('adds the line at the end of the journal, every line before kept', async () => {
    const before = await read(JOURNAL_02)
    const note = freezeNote({ session: SESSION_02, scene: SCENE, text: 'Ils fuient', now: NOW })
    expect(await addNote(deps(), note)).toEqual({ status: 'saved' })
    expect(await read(JOURNAL_02)).toBe(`${before}- 21:04 · La porte scellée · Ils fuient ^${note.id}\n`)
  })

  it('creates a missing journal with its properties, and no other file or folder', async () => {
    const before = await files()
    const note = freezeNote({ session: SESSION_01, scene: null, text: 'Arrivée\nau village', now: NOW })
    expect(await addNote(deps(), note)).toEqual({ status: 'saved' })
    expect(await read(JOURNAL_01)).toBe(
      `---\ntype: journal\nseance: "01"\n---\n\n- 21:04 · (hors scène) · Arrivée au village ^${note.id}\n`,
    )
    const after = await files()
    after.delete(JOURNAL_01)
    expect(after).toEqual(before)
  })

  it('changes only Journal.md, by lines added at the end, over several notes', async () => {
    const before = await files()
    const notes = ['Un', 'Deux · trois', 'Quatre'].map((text) => freezeNote({ session: SESSION_02, scene: SCENE, text, now: NOW }))
    for (const note of notes) expect(await addNote(deps(), note)).toEqual({ status: 'saved' })
    const after = await files()
    const journal = after.get(JOURNAL_02)!
    expect(journal.startsWith(before.get(JOURNAL_02)!)).toBe(true)
    expect(journal.slice(before.get(JOURNAL_02)!.length).split('\n').filter(Boolean)).toHaveLength(3)
    after.delete(JOURNAL_02)
    before.delete(JOURNAL_02)
    expect(after).toEqual(before)
  })

  it('gives an existing but empty journal its properties first', async () => {
    await writeFile(join(dir, JOURNAL_01), '')
    const note = freezeNote({ session: SESSION_01, scene: SCENE, text: 'Ils fuient', now: NOW })
    expect(await addNote(deps(), note)).toEqual({ status: 'saved' })
    expect(await read(JOURNAL_01)).toBe(
      `---\ntype: journal\nseance: "01"\n---\n\n- 21:04 · La porte scellée · Ils fuient ^${note.id}\n`,
    )
  })

  it('never adds a note sent again a second time', async () => {
    const note = freezeNote({ session: SESSION_02, scene: SCENE, text: 'Ils fuient', now: NOW })
    await addNote(deps(), note)
    const once = await read(JOURNAL_02)
    expect(await addNote(deps(), note)).toEqual({ status: 'saved' })
    expect(await read(JOURNAL_02)).toBe(once)
  })

  it('saves on a new try when the first write reached the file but its answer was lost', async () => {
    const real = localVaultWriter(dir)
    const lost: VaultWriter = {
      ...real,
      writeText: async (id, text) => {
        await real.writeText(id, text)
        throw new VaultError('offline', 'réponse perdue')
      },
    }
    const note = freezeNote({ session: SESSION_02, scene: SCENE, text: 'Ils fuient', now: NOW })
    expect(await addNote(deps(undefined, lost), note)).toMatchObject({ status: 'failed', kind: 'offline' })
    expect(await addNote(deps(), note)).toEqual({ status: 'saved' })
    expect((await read(JOURNAL_02)).split(`^${note.id}`)).toHaveLength(2)
  })

  it.each<VaultErrorKind>(['offline', 'auth-expired', 'rate-limited', 'forbidden'])(
    'returns a %s failure and leaves the journal as it was',
    async (kind) => {
      const before = await files()
      const fail = async (): Promise<never> => {
        throw new VaultError(kind)
      }
      const note = freezeNote({ session: SESSION_02, scene: SCENE, text: 'x', now: NOW })
      expect(await addNote(deps(undefined, { createText: fail, writeText: fail, markJournal: fail }), note)).toMatchObject({
        status: 'failed',
        kind,
      })
      expect(await addNote(deps(undefined, { createText: fail, writeText: fail, markJournal: fail }), { ...note, session: SESSION_01 })).toMatchObject({
        status: 'failed',
        kind,
      })
      const reader = localVaultReader(dir)
      expect(await addNote(deps({ ...reader, listChildren: fail }), note)).toMatchObject({ kind })
      expect(await files()).toEqual(before)
    },
  )

  it('fails with not-found when the ID is not read back', async () => {
    const lost: VaultWriter = { ...localVaultWriter(dir), writeText: async () => undefined }
    const note = freezeNote({ session: SESSION_02, scene: SCENE, text: 'x', now: NOW })
    expect(await addNote(deps(undefined, lost), note)).toMatchObject({ status: 'failed', kind: 'not-found' })
  })

  it('fails with not-found when the session folder is missing, creating nothing', async () => {
    const before = await files()
    const note = freezeNote({ session: SESSION_02, scene: SCENE, text: 'x', now: NOW })
    const absent = { ...note, session: { ...SESSION_02, sessionFolder: '03 - Absente' } }
    expect(await addNote(deps(), absent)).toMatchObject({ status: 'failed', kind: 'not-found' })
    expect(await files()).toEqual(before)
  })
})

/** A session folder in memory, its files with the creation times and marks Drive would list. */
function memorySession(files: Array<VaultEntry & { text: string }>) {
  const folders: Record<string, VaultEntry[]> = {
    [LOCAL_ROOT_ID]: [{ id: 'adv', name: 'Aventures', isFolder: true }],
    adv: [{ id: 'a', name: SESSION_02.adventure, isFolder: true }],
    a: [{ id: 's', name: 'Séances', isFolder: true }],
    s: [{ id: 'f', name: SESSION_02.sessionFolder, isFolder: true }],
  }
  const calls = { created: [] as string[], marked: [] as string[] }
  const byId = (id: string) => files.find((file) => file.id === id)!
  const vault: VaultReader = {
    listChildren: async (id) => (id === 'f' ? files.map(({ text: _text, ...entry }) => entry) : (folders[id] ?? [])),
    readText: async (id) => byId(id).text,
  }
  const writer: VaultWriter = {
    async createText(_folderId, name, text) {
      calls.created.push(name)
      files.push({ id: `new-${name}`, name, isFolder: false, text })
      return { id: `new-${name}`, name, isFolder: false }
    },
    writeText: async (id, text) => void (byId(id).text = text),
    markJournal: async (id) => void calls.marked.push(id),
  }
  return { deps: { vault, writer, rootId: LOCAL_ROOT_ID }, calls, text: (id: string) => byId(id).text }
}

describe('addNote: the journal found by its mark (story 3.12)', () => {
  const md = (id: string, name: string, created: string, journalMark = false) =>
    ({ id, name, isFolder: false, created, text: 'avant\n', ...(journalMark ? { journalMark } : {}) }) satisfies VaultEntry & { text: string }
  const note = () => freezeNote({ session: SESSION_02, scene: SCENE, text: 'Ils fuient', now: NOW })
  const line = (n: FrozenNote) => `avant\n- 21:04 · La porte scellée · Ils fuient ^${n.id}\n`

  it('Création: the Journal.md created carries the mark', async () => {
    const n = freezeNote({ session: SESSION_01, scene: null, text: 'x', now: NOW })
    expect(await addNote(deps(), n)).toEqual({ status: 'saved' })
    const entries = await localVaultReader(dir).listChildren(`${ADV}/01 - L'arrivée`)
    expect(entries.find((e) => e.name === 'Journal.md')).toMatchObject({ journalMark: true })
  })

  it('Marque posée: an unmarked Journal.md gets the note, then the mark', async () => {
    const before = await read(JOURNAL_02)
    const n = note()
    expect(await addNote(deps(), n)).toEqual({ status: 'saved' })
    expect(await read(JOURNAL_02)).toBe(`${before}- 21:04 · La porte scellée · Ils fuient ^${n.id}\n`)
    const entries = await localVaultReader(dir).listChildren(`${ADV}/02 - La crypte`)
    expect(entries.find((e) => e.name === 'Journal.md')).toMatchObject({ journalMark: true })
  })

  it('Marque posée: a mark that fails leaves the note saved, and the next note puts it', async () => {
    const real = localVaultWriter(dir)
    const markJournal = vi.fn(async (): Promise<void> => {
      throw new VaultError('rate-limited')
    })
    const n = note()
    expect(await addNote(deps(undefined, { ...real, markJournal }), n)).toEqual({ status: 'saved' })
    expect(markJournal).toHaveBeenCalledWith(JOURNAL_02)
    expect(await read(JOURNAL_02)).toContain(`^${n.id}`)
    const spy = { ...real, markJournal: vi.fn(real.markJournal) }
    expect(await addNote(deps(undefined, spy), note())).toEqual({ status: 'saved' })
    expect(spy.markJournal).toHaveBeenCalledWith(JOURNAL_02)
    expect(await addNote(deps(undefined, spy), note())).toEqual({ status: 'saved' })
    expect(spy.markJournal).toHaveBeenCalledTimes(1)
  })

  it('Marque posée: a mark that never answers does not hold the saved note', async () => {
    const markJournal = vi.fn(() => new Promise<void>(() => {}))
    const n = note()
    expect(await addNote(deps(undefined, { ...localVaultWriter(dir), markJournal }), n)).toEqual({ status: 'saved' })
    expect(markJournal).toHaveBeenCalledWith(JOURNAL_02)
    expect(await read(JOURNAL_02)).toContain(`^${n.id}`)
  })

  it('Renommé: a marked journal renamed gets the note, and no Journal.md is created', async () => {
    const renamed = `${ADV}/01 - L'arrivée/Notes de séance.md`
    await writeFile(join(dir, renamed), 'avant\n')
    await localVaultWriter(dir).markJournal(renamed)
    const n = freezeNote({ session: SESSION_01, scene: SCENE, text: 'Ils fuient', now: NOW })
    expect(await addNote(deps(), n)).toEqual({ status: 'saved' })
    expect(await read(renamed)).toBe(line(n))
    await expect(read(JOURNAL_01)).rejects.toThrow()
  })

  it('Renommé: an unmarked Journal.md beside the marked file, even older, receives nothing', async () => {
    const vault = memorySession([md('j', 'Journal.md', '2026-11-01T10:00:00.000Z'), md('n', 'Notes.md', '2026-12-01T10:00:00.000Z', true)])
    const n = note()
    expect(await addNote(vault.deps, n)).toEqual({ status: 'saved' })
    expect(vault.text('n')).toBe(line(n))
    expect(vault.text('j')).toBe('avant\n')
    expect(vault.calls).toEqual({ created: [], marked: [] })
  })

  it('Deux marqués: the oldest gets the note; at the same date, the smaller ID', async () => {
    const vault = memorySession([md('a', 'B.md', '2026-12-02T10:00:00.000Z', true), md('b', 'A.md', '2026-12-01T10:00:00.000Z', true)])
    const n = note()
    expect(await addNote(vault.deps, n)).toEqual({ status: 'saved' })
    expect([vault.text('b'), vault.text('a')]).toEqual([line(n), 'avant\n'])
    const tie = memorySession([md('b', 'A.md', '2026-12-01T10:00:00.000Z', true), md('a', 'B.md', '2026-12-01T10:00:00.000Z', true)])
    expect(await addNote(tie.deps, n)).toEqual({ status: 'saved' })
    expect([tie.text('a'), tie.text('b')]).toEqual([line(n), 'avant\n'])
    expect(tie.calls).toEqual({ created: [], marked: [] })
  })

  it('Deux par nom: the oldest Journal.md gets the note, then the mark', async () => {
    const vault = memorySession([md('x', 'Journal.md', '2026-12-02T10:00:00.000Z'), md('y', 'Journal.md', '2026-12-01T10:00:00.000Z')])
    const n = note()
    expect(await addNote(vault.deps, n)).toEqual({ status: 'saved' })
    expect([vault.text('y'), vault.text('x')]).toEqual([line(n), 'avant\n'])
    expect(vault.calls).toEqual({ created: [], marked: ['y'] })
  })
})

describe('SessionApp.addNote', () => {
  const auth: AuthSession = { getToken: async () => 't', signIn: async () => {}, isSignedIn: () => true, invalidate: () => {} }

  async function appAs(role: TabRole, writer: VaultWriter, isOnline = () => true) {
    const cache = createMemoryFileCache()
    await cache.setRootId(LOCAL_ROOT_ID)
    const lock = createMemoryTabLock()
    if (role === 'follower') lock.acquire(LEAD_LOCK, { onLead: () => {}, onWait: () => {} })
    const vault = { ...noVaultChanges(), ...localVaultReader(dir) }
    const app = createSessionApp({ auth, vault, writer, cache, state: createMemoryLocalState(), lock, isOnline })
    if (role !== 'pending') app.lead(() => {})
    expect(app.role()).toBe(role)
    return app
  }

  const spyWriter = () => {
    const real = localVaultWriter(dir)
    return { createText: vi.fn(real.createText), writeText: vi.fn(real.writeText), markJournal: vi.fn(real.markJournal) }
  }
  const note = (): FrozenNote => freezeNote({ session: SESSION_02, scene: SCENE, text: 'Ils fuient', now: NOW })

  it('writes from the leading tab', async () => {
    const app = await appAs('leader', spyWriter())
    const n = note()
    expect(await app.addNote(n)).toEqual({ status: 'saved' })
    expect(await read(JOURNAL_02)).toContain(`^${n.id}`)
  })

  it.each<TabRole>(['follower', 'pending'])('refuses a %s tab, without any write', async (role) => {
    const writer = spyWriter()
    const before = await files()
    const app = await appAs(role, writer)
    expect(await app.addNote(note())).toMatchObject({ status: 'failed', kind: 'forbidden' })
    expect(writer.createText).not.toHaveBeenCalled()
    expect(writer.writeText).not.toHaveBeenCalled()
    expect(await files()).toEqual(before)
  })

  it('writes a note sent again into its own session, not the one open when sent', async () => {
    const app = await appAs('leader', spyWriter())
    const n = freezeNote({ session: SESSION_01, scene: null, text: 'Avant', now: NOW })
    await app.chooseSession(2)
    expect(await app.addNote(n)).toEqual({ status: 'saved' })
    expect(await app.addNote(n)).toEqual({ status: 'saved' })
    expect((await read(JOURNAL_01)).split(`^${n.id}`)).toHaveLength(2)
    expect(await read(JOURNAL_02)).not.toContain(n.id)
  })

  it('keeps both of two notes sent without waiting for the first', async () => {
    const before = await read(JOURNAL_02)
    const app = await appAs('leader', spyWriter())
    const [a, b, c] = ['Un', 'Deux', 'Trois'].map((text) => freezeNote({ session: SESSION_02, scene: SCENE, text, now: NOW }))
    expect(await Promise.all([app.addNote(a), app.addNote(b), app.addNote(c)])).toEqual(Array(3).fill({ status: 'saved' }))
    const added = (await read(JOURNAL_02)).slice(before.length)
    expect(added).toBe([a, b, c].map((n) => `- 21:04 · La porte scellée · ${n.text} ^${n.id}\n`).join(''))
  })

  it('turns a failure to read the cache root into a failed result, and goes on with the next note', async () => {
    const cache = createMemoryFileCache()
    await cache.setRootId(LOCAL_ROOT_ID)
    const getRootId = vi.spyOn(cache, 'getRootId').mockRejectedValueOnce(new Error('IndexedDB'))
    const vault = { ...noVaultChanges(), ...localVaultReader(dir) }
    const app = createSessionApp({ auth, vault, writer: spyWriter(), cache, state: createMemoryLocalState(), lock: createMemoryTabLock() })
    app.lead(() => {})
    const first = app.addNote(note())
    expect(await app.addNote(note())).toEqual({ status: 'saved' })
    expect(await first).toMatchObject({ status: 'failed', kind: 'offline', detail: 'Error: IndexedDB' })
    expect(getRootId).toHaveBeenCalledTimes(2)
  })

  describe('a send without answer', () => {
    beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }))
    afterEach(() => vi.useRealTimers())

    it('fails offline after 20 s; a note that timed out behind it is never written, a later one is', async () => {
      const before = await read(JOURNAL_02)
      const real = localVaultWriter(dir)
      let release = () => {}
      const gate = new Promise<void>((resolve) => (release = resolve))
      const writeText = vi.fn(real.writeText).mockImplementationOnce(async (id, text) => {
        await gate
        await real.writeText(id, text)
      })
      const app = await appAs('leader', { ...real, writeText })
      const [a, b, c] = ['Bloquée', 'Expirée', 'Après'].map((text) => freezeNote({ session: SESSION_02, scene: SCENE, text, now: NOW }))
      let first: unknown = null
      void app.addNote(a).then((result) => (first = result))
      // Real file reads run until the held write; only the timers are fake.
      while (writeText.mock.calls.length === 0) await new Promise((resolve) => setImmediate(resolve))
      const second = app.addNote(b)
      await vi.advanceTimersByTimeAsync(NOTE_SEND_TIMEOUT_MS - 1)
      expect(first).toBeNull()
      await vi.advanceTimersByTimeAsync(1)
      expect(first).toMatchObject({ status: 'failed', kind: 'offline' })
      expect(await second).toMatchObject({ status: 'failed', kind: 'offline' })

      // The held write lands late: the note that expired behind it is skipped, nothing is erased.
      release()
      expect(await app.addNote(c)).toEqual({ status: 'saved' })
      const line = (n: FrozenNote) => `- 21:04 · La porte scellée · ${n.text} ^${n.id}\n`
      expect(await read(JOURNAL_02)).toBe(before + line(a) + line(c))
      expect(writeText).toHaveBeenCalledTimes(2)
      expect(vi.getTimerCount()).toBe(0)
    })

    it('clears its timer once the send is done', async () => {
      const app = await appAs('leader', spyWriter())
      expect(await app.addNote(note())).toEqual({ status: 'saved' })
      expect(vi.getTimerCount()).toBe(0)
    })
  })

  it('refuses without a writer, and fails offline without any write', async () => {
    const cache = createMemoryFileCache()
    const vault = { ...noVaultChanges(), ...localVaultReader(dir) }
    const bare = createSessionApp({ auth, vault, cache, state: createMemoryLocalState(), lock: createMemoryTabLock() })
    bare.lead(() => {})
    expect(await bare.addNote(note())).toMatchObject({ status: 'failed', kind: 'forbidden' })
    const writer = spyWriter()
    const offline = await appAs('leader', writer, () => false)
    expect(await offline.addNote(note())).toMatchObject({ status: 'failed', kind: 'offline' })
    expect(writer.writeText).not.toHaveBeenCalled()
  })
})
