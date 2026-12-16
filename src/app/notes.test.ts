import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LOCAL_ROOT_ID, localVaultReader } from '../adapters/local/localVaultReader'
import { localVaultWriter } from '../adapters/local/localVaultWriter'
import { createMemoryFileCache } from '../adapters/memory/memoryFileCache'
import { createMemoryLocalState } from '../adapters/memory/memoryLocalState'
import { createMemoryNoteOutbox } from '../adapters/memory/memoryNoteOutbox'
import type { SceneRef } from '../domain/scenes'
import { VaultError, type VaultEntry, type VaultErrorKind, type VaultReader, type VaultWriter } from '../ports'
import { createNoteSender } from './noteSender'
import { addNotes, freezeNote, type FrozenNote, type NoteDeps, type NoteResult, type NoteSession } from './notes'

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

/** One note through `addNotes`, as the 3.3 sent it: saved once read back, else failed with its kind. */
async function addNote(noteDeps: NoteDeps, note: FrozenNote): Promise<NoteResult> {
  const sent = await addNotes(noteDeps, [note])
  if (sent.saved.length === 1) return { status: 'saved' }
  if (!sent.error) throw new Error('missing without an error')
  return { status: 'failed', ...sent.error }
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

describe('freezeNote: the house-rule mark (story 3.5)', () => {
  it('fixes the mark only when asked', () => {
    expect(freezeNote({ session: SESSION_02, scene: SCENE, text: 'x', now: NOW, houseRule: true }).houseRule).toBe(true)
    for (const houseRule of [undefined, false]) {
      expect(freezeNote({ session: SESSION_02, scene: SCENE, text: 'x', now: NOW, houseRule })).not.toHaveProperty('houseRule')
    }
  })

  it('the queued note keeps it, and the sender writes `#regle-maison` before its ID', async () => {
    const before = await read(JOURNAL_02)
    const marked = freezeNote({ session: SESSION_02, scene: SCENE, text: 'Critique sur 19', now: NOW, houseRule: true })
    const plain = freezeNote({ session: SESSION_02, scene: SCENE, text: 'Sans marque', now: NOW })
    const outbox = createMemoryNoteOutbox()
    for (const note of [marked, plain]) await outbox.add({ ...note, queuedAt: 0 })
    expect((await outbox.list()).map((n) => n.houseRule)).toEqual([true, undefined])
    const sender = createNoteSender({ outbox, ...deps(), cache: createMemoryFileCache([], LOCAL_ROOT_ID), state: createMemoryLocalState(), canSend: () => true })
    await sender.send()
    expect(await read(JOURNAL_02)).toBe(
      `${before}- 21:04 · La porte scellée · Critique sur 19 #regle-maison ^${marked.id}\n- 21:04 · La porte scellée · Sans marque ^${plain.id}\n`,
    )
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

describe('addNotes: the notes of one session in one write', () => {
  const notes = (...texts: string[]) => texts.map((text) => freezeNote({ session: SESSION_02, scene: SCENE, text, now: NOW }))
  const lineOf = (n: FrozenNote) => `- 21:04 · La porte scellée · ${n.text} ^${n.id}\n`

  it('adds every line in their order, in a single write, then reads them back', async () => {
    const before = await read(JOURNAL_02)
    const writer = { ...localVaultWriter(dir), writeText: vi.fn(localVaultWriter(dir).writeText) }
    const batch = notes('Un', 'Deux', 'Trois')
    expect(await addNotes(deps(undefined, writer), batch)).toEqual({ saved: batch.map((n) => n.id), missing: [] })
    expect(await read(JOURNAL_02)).toBe(before + batch.map(lineOf).join(''))
    expect(writer.writeText).toHaveBeenCalledTimes(1)
  })

  it('writes nothing for notes already in the journal, and still saves them', async () => {
    const [a, b] = notes('Un', 'Deux')
    await addNotes(deps(), [a])
    const writer = { ...localVaultWriter(dir), writeText: vi.fn(localVaultWriter(dir).writeText) }
    expect(await addNotes(deps(undefined, writer), [a])).toEqual({ saved: [a.id], missing: [] })
    expect(writer.writeText).not.toHaveBeenCalled()
    expect(await addNotes(deps(undefined, writer), [a, b])).toEqual({ saved: [a.id, b.id], missing: [] })
    expect((await read(JOURNAL_02)).split(`^${a.id}`)).toHaveLength(2)
  })

  it('reports the notes not read back as missing, not-found', async () => {
    const [a, b] = notes('Un', 'Deux')
    const real = localVaultWriter(dir)
    const dropB: VaultWriter = { ...real, writeText: (id, text) => real.writeText(id, text.replace(lineOf(b), '')) }
    expect(await addNotes(deps(undefined, dropB), [a, b])).toEqual({ saved: [a.id], missing: [b.id], error: { kind: 'not-found', detail: `^${b.id}` } })
  })

  it('writes nothing once its signal is aborted, and fails offline', async () => {
    const before = await files()
    const controller = new AbortController()
    const reader = localVaultReader(dir)
    const vault: VaultReader = {
      ...reader,
      readText: async (id, options) => {
        const text = await reader.readText(id, options)
        controller.abort()
        return text
      },
    }
    const writer = { ...localVaultWriter(dir), writeText: vi.fn(localVaultWriter(dir).writeText), createText: vi.fn(localVaultWriter(dir).createText) }
    const [a] = notes('Un')
    expect(await addNotes(deps(vault, writer), [a], controller.signal)).toMatchObject({ saved: [], missing: [a.id], error: { kind: 'offline' } })
    expect(writer.writeText).not.toHaveBeenCalled()
    expect(await files()).toEqual(before)
  })

  it('passes its signal to every request', async () => {
    const { signal } = new AbortController()
    const reader = localVaultReader(dir)
    const seen: Array<AbortSignal | undefined> = []
    const vault: VaultReader = {
      listChildren: (id, options) => (seen.push(options?.signal), reader.listChildren(id, options)),
      readText: (id, options) => (seen.push(options?.signal), reader.readText(id, options)),
    }
    const real = localVaultWriter(dir)
    const writer: VaultWriter = { ...real, writeText: (id, text, options) => (seen.push(options?.signal), real.writeText(id, text)) }
    await addNotes(deps(vault, writer), notes('Un'), signal)
    expect(seen.length).toBeGreaterThan(5)
    expect(seen.every((s) => s === signal)).toBe(true)
  })

  it('does nothing without notes', async () => {
    const vault = { listChildren: vi.fn(), readText: vi.fn() }
    expect(await addNotes(deps(vault), [])).toEqual({ saved: [], missing: [] })
    expect(vault.listChildren).not.toHaveBeenCalled()
  })
})

/**
 * Two vaults in memory, as Drive holds them, by ID: the root `r1` and another copy `r2` with the
 * same adventure. Folders can be renamed or put in the trash (a trashed folder lists empty).
 */
function memoryDrive() {
  type Node = VaultEntry & { parent: string; text?: string }
  const nodes: Node[] = []
  const folder = (id: string, parent: string, name: string) => nodes.push({ id, parent, name, isFolder: true })
  const file = (id: string, parent: string, name: string, text: string) => nodes.push({ id, parent, name, isFolder: false, text })
  for (const root of ['r1', 'r2']) {
    folder(`${root}-adv`, root, 'Aventures')
    folder(`${root}-a`, `${root}-adv`, SESSION_02.adventure)
    folder(`${root}-s`, `${root}-a`, 'Séances')
    folder(`${root}-f`, `${root}-s`, SESSION_02.sessionFolder)
    file(`${root}-prep`, `${root}-f`, 'Préparation.md', '# Préparation\n')
    file(`${root}-journal`, `${root}-f`, 'Journal.md', 'avant\n')
  }
  const trashed = new Set<string>()
  const byId = (id: string) => nodes.find((node) => node.id === id)!
  const vault: VaultReader = {
    listChildren: async (id) =>
      // Drive lists nothing in a folder deleted or in the trash.
      trashed.has(id) || (!['r1', 'r2'].includes(id) && !nodes.some((node) => node.id === id))
        ? []
        : nodes.filter((node) => node.parent === id).map(({ id, name, isFolder }) => ({ id, name, isFolder })),
    readText: async (id) => byId(id).text ?? '',
  }
  const created: string[] = []
  const writer: VaultWriter = {
    async createText(folderId, name, text) {
      created.push(`${folderId}/${name}`)
      nodes.push({ id: `new-${folderId}`, parent: folderId, name, isFolder: false, text })
      return { id: `new-${folderId}`, name, isFolder: false }
    },
    writeText: async (id, text) => void (byId(id).text = text),
    markJournal: async () => undefined,
  }
  return {
    vault,
    writer,
    created,
    text: (id: string) => byId(id).text,
    rename: (id: string, name: string) => void (byId(id).name = name),
    trash: (id: string) => void trashed.add(id),
    remove: (id: string) => void nodes.splice(nodes.indexOf(byId(id)), 1),
  }
}

describe('addNotes: by the ID of the session folder, fixed when taken (AD-9, R14, C5)', () => {
  const withId = (text: string) =>
    freezeNote({ session: { ...SESSION_02, sessionFolderId: 'r1-f' }, scene: SCENE, text, now: NOW })
  const line = (n: FrozenNote) => `- 21:04 · La porte scellée · ${n.text} ^${n.id}\n`

  it('freezeNote fixes the folder ID with the session, when given', () => {
    expect(withId('x').session).toEqual({ ...SESSION_02, sessionFolderId: 'r1-f' })
  })

  it.each([
    ['the session folder', 'r1-f', '02 - La crypte (bis)'],
    ['the adventure folder', 'r1-a', 'Autre aventure'],
  ])('Séance renommée: %s renamed, the note goes to the journal of the renamed folder', async (_what, id, name) => {
    const drive = memoryDrive()
    drive.rename(id, name)
    const n = withId('Ils fuient')
    expect(await addNotes({ vault: drive.vault, writer: drive.writer, rootId: 'r1' }, [n])).toEqual({ saved: [n.id], missing: [] })
    expect(drive.text('r1-journal')).toBe(`avant\n${line(n)}`)
    expect(drive.created).toEqual([])
  })

  it.each([
    ['in the trash', (drive: ReturnType<typeof memoryDrive>) => drive.trash('r1-f')],
    ['deleted', (drive: ReturnType<typeof memoryDrive>) => drive.remove('r1-f')],
    ['without its preparation', (drive: ReturnType<typeof memoryDrive>) => drive.remove('r1-prep')],
  ])('Dossier %s: not-found, nothing created nor written', async (_what, change) => {
    const drive = memoryDrive()
    change(drive)
    const n = withId('Perdue')
    expect(await addNotes({ vault: drive.vault, writer: drive.writer, rootId: 'r1' }, [n])).toMatchObject({
      saved: [],
      missing: [n.id],
      error: { kind: 'not-found' },
    })
    expect(drive.created).toEqual([])
    expect([drive.text('r1-journal'), drive.text('r2-journal')]).toEqual(['avant\n', 'avant\n'])
  })

  it('Racine changée: the note goes to the folder it was taken in, nothing written under the other root', async () => {
    const drive = memoryDrive()
    const n = withId('Ici')
    expect(await addNotes({ vault: drive.vault, writer: drive.writer, rootId: 'r2' }, [n])).toEqual({ saved: [n.id], missing: [] })
    expect(drive.text('r1-journal')).toBe(`avant\n${line(n)}`)
    expect(drive.text('r2-journal')).toBe('avant\n')
    expect(drive.created).toEqual([])
  })

  it('Note ancienne: without a folder ID, the note goes by its names below the root given, as before', async () => {
    const drive = memoryDrive()
    const n = freezeNote({ session: SESSION_02, scene: SCENE, text: 'Ancienne', now: NOW })
    expect(await addNotes({ vault: drive.vault, writer: drive.writer, rootId: 'r2' }, [n])).toEqual({ saved: [n.id], missing: [] })
    expect(drive.text('r2-journal')).toBe(`avant\n${line(n)}`)
    expect(drive.text('r1-journal')).toBe('avant\n')
    // Sent again: never doubled.
    expect(await addNotes({ vault: drive.vault, writer: drive.writer, rootId: 'r2' }, [n])).toEqual({ saved: [n.id], missing: [] })
    expect(drive.text('r2-journal')).toBe(`avant\n${line(n)}`)
  })
})
