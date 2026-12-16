import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LOCAL_ROOT_ID, localVaultReader } from '../adapters/local/localVaultReader'
import { localVaultWriter } from '../adapters/local/localVaultWriter'
import { createMemoryFileCache } from '../adapters/memory/memoryFileCache'
import { createMemoryLocalState, createMemoryLocalStore } from '../adapters/memory/memoryLocalState'
import { createMemoryNoteOutbox } from '../adapters/memory/memoryNoteOutbox'
import type { SceneRef } from '../domain/scenes'
import { VaultError, type LocalState, type NoteOutbox, type QueuedNote, type VaultErrorKind, type VaultReader, type VaultWriter } from '../ports'
import { createNoteSender, NOTE_SEND_GUARD_MS, NOTE_SEND_TIMEOUT_MS } from './noteSender'
import { freezeNote, type NoteSession } from './notes'

// The one sender of the outbox (story 3.4), on a copy of the example vault: the matrix of the plan,
// but the bar (see SessionPage.notes.dom.test.tsx).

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
  dir = await mkdtemp(join(tmpdir(), 'vault-sender-'))
  await cp(FIXTURE, dir, { recursive: true })
})
afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  await rm(dir, { recursive: true, force: true })
})

const read = (path: string) => readFile(join(dir, path), 'utf8')
const queued = (text: string, session = SESSION_02): QueuedNote => ({ ...freezeNote({ session, scene: SCENE, text, now: NOW }), queuedAt: 0 })
const lineOf = (n: QueuedNote) => `- 21:04 · La porte scellée · ${n.text} ^${n.id}\n`
const ids = async (outbox: NoteOutbox) => (await outbox.list()).map((n) => n.id)

async function files(): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) out.set(relative(dir, join(entry.parentPath, entry.name)), await readFile(join(entry.parentPath, entry.name), 'utf8'))
  }
  return out
}

/** The local vault, every call counted. */
function spyVault() {
  const reader = localVaultReader(dir)
  const writer = localVaultWriter(dir)
  return {
    vault: { listChildren: vi.fn(reader.listChildren), readText: vi.fn(reader.readText) } satisfies VaultReader,
    writer: { createText: vi.fn(writer.createText), writeText: vi.fn(writer.writeText), markJournal: vi.fn(writer.markJournal) } satisfies VaultWriter,
  }
}

interface SenderOptions {
  outbox: NoteOutbox
  vault?: VaultReader
  writer?: VaultWriter
  canSend?: () => true | 'offline' | 'forbidden'
  onPass?: () => void
  onSaved?: (ids: readonly string[]) => void
  state?: LocalState
}

function senderWith({
  outbox,
  vault = localVaultReader(dir),
  writer = localVaultWriter(dir),
  canSend = () => true,
  onPass,
  onSaved,
  state = createMemoryLocalState(),
}: SenderOptions) {
  return createNoteSender({ outbox, vault, writer, cache: createMemoryFileCache([], LOCAL_ROOT_ID), state, canSend, onPass, onSaved })
}

/** Moves the clock of `Date.now` (only) forward by `ms` from now on. */
function later(ms: number) {
  const real = Date.now.bind(Date)
  const start = real()
  vi.spyOn(Date, 'now').mockImplementation(() => start + ms + (real() - start))
}

async function outboxOf(...notes: QueuedNote[]) {
  const outbox = createMemoryNoteOutbox()
  for (const note of notes) await outbox.add(note)
  return outbox
}

/** Lets real file reads run, for up to 5 s of real time, while only the timers are fake. */
async function until(done: () => boolean) {
  const end = Date.now() + 5_000
  while (!done() && Date.now() < end) await new Promise((resolve) => setImmediate(resolve))
  if (!done()) throw new Error('never happened')
}

describe('noteSender', () => {
  it('En ligne: the note goes to its journal, is read back, then leaves the outbox', async () => {
    const before = await read(JOURNAL_02)
    const a = queued('Ils fuient')
    const outbox = await outboxOf(a)
    const sender = senderWith({ outbox })
    const result = sender.result(a.id)
    await sender.send()
    expect(await result).toEqual({ status: 'saved' })
    expect(await read(JOURNAL_02)).toBe(before + lineOf(a))
    expect(await ids(outbox)).toEqual([])
  })

  it('Hors ligne: every note waits as offline, without any call to Drive', async () => {
    const notes = ['Un', 'Deux', 'Trois'].map((text) => queued(text))
    const outbox = await outboxOf(...notes)
    const { vault, writer } = spyVault()
    const sender = senderWith({ outbox, vault, writer, canSend: () => 'offline' })
    const results = notes.map((n) => sender.result(n.id))
    await sender.send()
    expect(await Promise.all(results)).toEqual(Array(3).fill({ status: 'pending', kind: 'offline' }))
    expect(await ids(outbox)).toEqual(notes.map((n) => n.id))
    expect([vault.listChildren, vault.readText, writer.writeText, writer.createText].map((f) => f.mock.calls.length)).toEqual([0, 0, 0, 0])
  })

  it('Rechargement: a new sender on the same outbox sends its notes, in order, each once', async () => {
    const before = await read(JOURNAL_02)
    const notes = ['Un', 'Deux', 'Trois'].map((text) => queued(text))
    const outbox = await outboxOf(...notes)
    await senderWith({ outbox, canSend: () => 'offline' }).send()
    await senderWith({ outbox }).send()
    await senderWith({ outbox }).send()
    expect(await read(JOURNAL_02)).toBe(before + notes.map(lineOf).join(''))
    expect(await ids(outbox)).toEqual([])
  })

  it('Deux séances: one write per journal, the notes in the order they were taken', async () => {
    const before = await read(JOURNAL_02)
    const [a, b, c] = [queued('A', SESSION_01), queued('B'), queued('C', SESSION_01)]
    const outbox = await outboxOf(a, b, c)
    const { vault, writer } = spyVault()
    await senderWith({ outbox, vault, writer }).send()
    expect(await read(JOURNAL_01)).toBe(`---\ntype: journal\nseance: "01"\n---\n\n${lineOf(a)}${lineOf(c)}`)
    expect(await read(JOURNAL_02)).toBe(before + lineOf(b))
    expect(writer.createText).toHaveBeenCalledTimes(1)
    expect(writer.writeText).toHaveBeenCalledTimes(1)
    expect(await ids(outbox)).toEqual([])
  })

  it('Déjà écrite: a note whose ID is in the journal is not written again, and leaves the outbox', async () => {
    const a = queued('Déjà')
    await writeFile(join(dir, JOURNAL_02), (await read(JOURNAL_02)) + lineOf(a))
    const once = await read(JOURNAL_02)
    const outbox = await outboxOf(a)
    const { vault, writer } = spyVault()
    const sender = senderWith({ outbox, vault, writer })
    const result = sender.result(a.id)
    await sender.send()
    expect(await result).toEqual({ status: 'saved' })
    expect(writer.writeText).not.toHaveBeenCalled()
    expect(await read(JOURNAL_02)).toBe(once)
    expect(await ids(outbox)).toEqual([])
  })

  it.each<VaultErrorKind>(['auth-expired', 'forbidden', 'not-found', 'rate-limited'])(
    'Échec durable %s: the note stays, waits with its kind, and goes at the next send',
    async (kind) => {
      const before = await files()
      const a = queued('Tenace')
      const outbox = await outboxOf(a)
      const real = localVaultWriter(dir)
      let failing = true
      const writer: VaultWriter = {
        ...real,
        writeText: async (id, text) => {
          if (failing) throw new VaultError(kind, 'Détail brut')
          await real.writeText(id, text)
        },
      }
      const sender = senderWith({ outbox, writer })
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const result = sender.result(a.id)
        await sender.send()
        expect(await result).toEqual({ status: 'pending', kind })
        expect(await ids(outbox)).toEqual([a.id])
      }
      expect(await files()).toEqual(before)
      failing = false
      const result = sender.result(a.id)
      await sender.send()
      expect(await result).toEqual({ status: 'saved' })
      expect(await ids(outbox)).toEqual([])
    },
  )

  it('Échec durable: a missing session folder waits as not-found, creating nothing', async () => {
    const before = await files()
    const a = queued('Perdue', { ...SESSION_02, sessionFolder: '03 - Absente' })
    const outbox = await outboxOf(a)
    const sender = senderWith({ outbox })
    const result = sender.result(a.id)
    await sender.send()
    expect(await result).toEqual({ status: 'pending', kind: 'not-found' })
    expect(await files()).toEqual(before)
    expect(await ids(outbox)).toEqual([a.id])
  })

  it('Deux onglets: a follower sends nothing, then sends all once it leads', async () => {
    const a = queued('Reprise')
    const outbox = await outboxOf(a)
    const { vault, writer } = spyVault()
    let leads = false
    const sender = senderWith({ outbox, vault, writer, canSend: () => (leads ? true : 'forbidden') })
    const waiting = sender.result(a.id)
    await sender.send()
    expect(await waiting).toEqual({ status: 'pending', kind: 'forbidden' })
    expect(vault.listChildren).not.toHaveBeenCalled()
    leads = true
    await sender.send()
    expect(await ids(outbox)).toEqual([])
    expect(await read(JOURNAL_02)).toContain(`^${a.id}`)
  })

  it('never runs two passes at once: a send during a pass runs one more after it', async () => {
    const before = await read(JOURNAL_02)
    const real = localVaultWriter(dir)
    let inFlight = 0
    let most = 0
    let release = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const writeText = vi.fn(async (id: string, text: string) => {
      inFlight += 1
      most = Math.max(most, inFlight)
      await gate
      await real.writeText(id, text)
      inFlight -= 1
    })
    const [a, b, c] = ['Un', 'Deux', 'Trois'].map((text) => queued(text))
    const outbox = await outboxOf(a)
    const list = vi.spyOn(outbox, 'list')
    const sender = senderWith({ outbox, writer: { ...real, writeText } })
    const first = sender.send()
    await until(() => writeText.mock.calls.length === 1)
    await outbox.add(b)
    const second = sender.send()
    await outbox.add(c)
    const third = sender.send()
    expect(list).toHaveBeenCalledTimes(1)
    release()
    await Promise.all([first, second, third])
    expect(most).toBe(1)
    expect(list).toHaveBeenCalledTimes(2)
    expect(writeText).toHaveBeenCalledTimes(2)
    expect(await read(JOURNAL_02)).toBe(before + [a, b, c].map(lineOf).join(''))
    expect(await ids(outbox)).toEqual([])
  })

  it('goes on with the next session when the outbox fails to forget a note; the next pass forgets it', async () => {
    const a = queued('Un')
    const outbox = await outboxOf(a)
    const remove = vi.spyOn(outbox, 'remove').mockRejectedValueOnce(new Error('IndexedDB'))
    const sender = senderWith({ outbox })
    const result = sender.result(a.id)
    await sender.send()
    expect(await result).toEqual({ status: 'saved' })
    expect(await ids(outbox)).toEqual([a.id])
    await sender.send()
    expect(await ids(outbox)).toEqual([])
    expect(remove).toHaveBeenCalledTimes(2)
    expect((await read(JOURNAL_02)).split(`^${a.id}`)).toHaveLength(2)
  })

  it('a pass whose outbox cannot be read tells every note waiting, and never rejects', async () => {
    const outbox = createMemoryNoteOutbox()
    vi.spyOn(outbox, 'list').mockRejectedValueOnce(new Error('IndexedDB'))
    const sender = senderWith({ outbox })
    const result = sender.result('nabc')
    await expect(sender.send()).resolves.toBeUndefined()
    expect(await result).toEqual({ status: 'pending', kind: 'storage' })
  })

  it('a pass whose cache fails with a vault error keeps its kind', async () => {
    const outbox = await outboxOf(queued('Un'))
    const cache = createMemoryFileCache([], LOCAL_ROOT_ID)
    vi.spyOn(cache, 'getRootId').mockRejectedValueOnce(new VaultError('auth-expired'))
    const [n] = await outbox.list()
    const sender = createNoteSender({ outbox, vault: localVaultReader(dir), writer: localVaultWriter(dir), cache, state: createMemoryLocalState(), canSend: () => true })
    const result = sender.result(n.id)
    await sender.send()
    expect(await result).toEqual({ status: 'pending', kind: 'auth-expired' })
  })

  describe('Sans réponse', () => {
    beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }))

    /** A Drive whose writes never answer while `silent`; with `deaf`, it ignores the abort too. */
    function silentWriter(deaf = false) {
      const real = localVaultWriter(dir)
      const state = { silent: true, signals: [] as AbortSignal[], texts: [] as string[] }
      const writeText = vi.fn((id: string, text: string, options?: { signal?: AbortSignal }) => {
        if (!state.silent) return real.writeText(id, text)
        if (options?.signal) state.signals.push(options.signal)
        // The text of the silent write, that Drive may still apply later.
        state.texts.push(text)
        return new Promise<void>((_resolve, reject) => {
          if (!deaf) options?.signal?.addEventListener('abort', () => reject(new VaultError('offline', 'aborted')))
        })
      })
      return { state, writer: { ...real, writeText } }
    }

    it.each([false, true])('gives up at 20 s, its requests aborted, and the next notes go (deaf Drive: %s)', async (deaf) => {
      const before = await read(JOURNAL_02)
      const { state, writer } = silentWriter(deaf)
      const a = queued('Bloquée')
      const outbox = await outboxOf(a)
      const sender = senderWith({ outbox, writer })
      let first: unknown = null
      void sender.result(a.id).then((result) => (first = result))
      const pass = sender.send()
      await until(() => writer.writeText.mock.calls.length === 1)
      await vi.advanceTimersByTimeAsync(NOTE_SEND_TIMEOUT_MS - 1)
      expect(first).toBeNull()
      await vi.advanceTimersByTimeAsync(1)
      await pass
      expect(first).toEqual({ status: 'pending', kind: 'offline' })
      expect(state.signals[0].aborted).toBe(true)
      expect(await ids(outbox)).toEqual([a.id])

      state.silent = false
      const b = queued('Après')
      await outbox.add(b)
      await sender.send()
      expect(await read(JOURNAL_02)).toBe(before + lineOf(a) + lineOf(b))
      // Read back, but kept on the device for the guard after the aborted write (C5).
      expect(await ids(outbox)).toEqual([a.id, b.id])
      later(NOTE_SEND_GUARD_MS)
      await sender.send()
      expect(await read(JOURNAL_02)).toBe(before + lineOf(a) + lineOf(b))
      expect(await ids(outbox)).toEqual([])
      expect(vi.getTimerCount()).toBe(0)
    })

    /** A first pass whose write of `a` stays silent and is aborted at 20 s; the state keeps the guard. */
    async function abandoned(state: LocalState, deaf = true) {
      const silent = silentWriter(deaf)
      const a = queued('Bloquée')
      const outbox = await outboxOf(a)
      const pass = senderWith({ outbox, writer: silent.writer, state }).send()
      await until(() => silent.writer.writeText.mock.calls.length === 1)
      await vi.advanceTimersByTimeAsync(NOTE_SEND_TIMEOUT_MS)
      await pass
      silent.state.silent = false
      return { a, outbox, silent }
    }

    it('Écriture tardive: a note erased by the aborted write landing late is at the end again, once', async () => {
      const before = await read(JOURNAL_02)
      const state = createMemoryLocalState()
      const { a, outbox, silent } = await abandoned(state)
      const sender = senderWith({ outbox, writer: silent.writer, state })
      const b = queued('Après')
      await outbox.add(b)
      await sender.send()
      expect(await read(JOURNAL_02)).toBe(before + lineOf(a) + lineOf(b))
      expect(await ids(outbox)).toEqual([a.id, b.id])

      // Drive applies the aborted write now: its text has `a`, not `b`.
      expect(silent.state.texts).toEqual([before + lineOf(a)])
      await writeFile(join(dir, JOURNAL_02), silent.state.texts[0])
      const c = queued('Encore')
      await outbox.add(c)
      await sender.send()
      expect(await read(JOURNAL_02)).toBe(before + lineOf(a) + lineOf(b) + lineOf(c))
      expect(await ids(outbox)).toEqual([a.id, b.id, c.id])

      // Fin de garde: a pass that starts after it forgets the notes read back.
      later(NOTE_SEND_GUARD_MS)
      await sender.send()
      expect(await read(JOURNAL_02)).toBe(before + lineOf(a) + lineOf(b) + lineOf(c))
      expect(await ids(outbox)).toEqual([])
    })

    it('Garde après rechargement: a new sender on the same device keeps the notes read back until the guard ends', async () => {
      const before = await read(JOURNAL_02)
      const store = createMemoryLocalStore()
      const { a, outbox } = await abandoned(store.tab())
      // The tab reloaded: a new sender, a new state over the same storage.
      const reloaded = senderWith({ outbox, state: store.tab() })
      await reloaded.send()
      expect(await read(JOURNAL_02)).toBe(before + lineOf(a))
      expect(await ids(outbox)).toEqual([a.id])
      later(NOTE_SEND_GUARD_MS - 1_000)
      await reloaded.send()
      expect(await ids(outbox)).toEqual([a.id])
      vi.restoreAllMocks()
      later(NOTE_SEND_GUARD_MS)
      await senderWith({ outbox, state: store.tab() }).send()
      expect(await read(JOURNAL_02)).toBe(before + lineOf(a))
      expect(await ids(outbox)).toEqual([])
    })

    it('one guard for the whole outbox: an old note (no folder ID) and a new one of the same session are both held', async () => {
      const state = createMemoryLocalState()
      const { a, outbox } = await abandoned(state)
      const fresh = queued('Nouvelle', { ...SESSION_02, sessionFolderId: `${ADV}/02 - La crypte` })
      const other = queued('Ailleurs', SESSION_01)
      for (const n of [fresh, other]) await outbox.add(n)
      await senderWith({ outbox, state }).send()
      expect(await read(JOURNAL_02)).toContain(`^${fresh.id}`)
      expect(await read(JOURNAL_01)).toContain(`^${other.id}`)
      expect(await ids(outbox)).toEqual([a.id, fresh.id, other.id])
      later(NOTE_SEND_GUARD_MS)
      await senderWith({ outbox, state }).send()
      expect(await ids(outbox)).toEqual([])
    })

    it('Notes relues pendant la garde: onSaved hears the notes read back, though they stay on the device', async () => {
      const state = createMemoryLocalState()
      const { a, outbox } = await abandoned(state)
      const onSaved = vi.fn()
      await senderWith({ outbox, state, onSaved }).send()
      expect(await ids(outbox)).toEqual([a.id])
      expect(onSaved).toHaveBeenCalledWith([a.id])
    })

    it('a pass that starts inside the guard and ends after it keeps its notes; the next pass forgets them', async () => {
      const state = createMemoryLocalState()
      const { a, outbox } = await abandoned(state)
      const real = localVaultWriter(dir)
      // The guard ends while the write is under way.
      const writeText = vi.fn(async (id: string, text: string) => {
        later(NOTE_SEND_GUARD_MS)
        await real.writeText(id, text)
      })
      await senderWith({ outbox, state, writer: { ...real, writeText } }).send()
      expect(writeText).toHaveBeenCalledTimes(1)
      expect(await read(JOURNAL_02)).toContain(`^${a.id}`)
      expect(await ids(outbox)).toEqual([a.id])
      await senderWith({ outbox, state }).send()
      expect(await ids(outbox)).toEqual([])
    })

    it('a device that cannot keep the guard still sends, and forgets the notes read back', async () => {
      const refusing: LocalState = {
        get: () => {
          throw new Error('refused')
        },
        set: () => {
          throw new Error('refused')
        },
        subscribe: () => () => {},
      }
      const { a, outbox } = await abandoned(refusing)
      await senderWith({ outbox, state: refusing }).send()
      expect(await read(JOURNAL_02)).toContain(`^${a.id}`)
      expect(await ids(outbox)).toEqual([])
    })

    it('clears its timer once a write is done', async () => {
      const outbox = await outboxOf(queued('Vite'))
      await senderWith({ outbox }).send()
      expect(vi.getTimerCount()).toBe(0)
    })
  })

  describe('onSaved (story « La ligne d’état dit vrai »)', () => {
    it('hears only the notes read back, once per pass that reads them back', async () => {
      const a = queued('Un')
      const outbox = await outboxOf(a)
      const onSaved = vi.fn()
      await senderWith({ outbox, canSend: () => 'offline', onSaved }).send()
      expect(onSaved).not.toHaveBeenCalled()
      await senderWith({ outbox, onSaved }).send()
      expect(onSaved).toHaveBeenCalledTimes(1)
      expect(onSaved).toHaveBeenCalledWith([a.id])
    })
  })

  describe('onPass (story 3.15)', () => {
    it('is heard after each pass, once the outbox has changed', async () => {
      const outbox = await outboxOf(queued('Un'))
      const seen: number[] = []
      const sender = senderWith({ outbox, onPass: () => void outbox.list().then((notes) => seen.push(notes.length)) })
      await sender.send()
      await until(() => seen.length === 1)
      expect(seen).toEqual([0])
    })

    it('is heard after a pass that sends nothing: offline, or an empty outbox', async () => {
      const onPass = vi.fn()
      await senderWith({ outbox: await outboxOf(queued('Un')), canSend: () => 'offline', onPass }).send()
      await senderWith({ outbox: await outboxOf(), onPass }).send()
      expect(onPass).toHaveBeenCalledTimes(2)
    })
  })

  it('without a cached root, a note that carries its folder ID still goes; one without waits as not-found', async () => {
    const withId = queued('Par son dossier', { ...SESSION_02, sessionFolderId: `${ADV}/02 - La crypte` })
    const old = queued('Par son nom')
    const outbox = await outboxOf(withId, old)
    const sender = createNoteSender({
      outbox,
      vault: localVaultReader(dir),
      writer: localVaultWriter(dir),
      cache: createMemoryFileCache(),
      state: createMemoryLocalState(),
      canSend: () => true,
    })
    const results = [sender.result(withId.id), sender.result(old.id)]
    await sender.send()
    expect(await Promise.all(results)).toEqual([{ status: 'saved' }, { status: 'pending', kind: 'not-found' }])
    expect(await read(JOURNAL_02)).toContain(`^${withId.id}`)
    expect(await read(JOURNAL_02)).not.toContain(`^${old.id}`)
    expect(await ids(outbox)).toEqual([old.id])
  })
})
