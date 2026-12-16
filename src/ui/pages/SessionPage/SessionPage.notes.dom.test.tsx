// @vitest-environment happy-dom
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { act, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createLocalStorageState } from '../../../adapters/browser-storage/localStorageState'
import { LOCAL_ROOT_ID, localVaultReader } from '../../../adapters/local/localVaultReader'
import { localVaultWriter } from '../../../adapters/local/localVaultWriter'
import { createMemoryFileCache } from '../../../adapters/memory/memoryFileCache'
import { createMemoryLocalStore } from '../../../adapters/memory/memoryLocalState'
import { createMemoryNoteOutbox } from '../../../adapters/memory/memoryNoteOutbox'
import { createMemoryTabLock } from '../../../adapters/memory/memoryTabLock'
import { createMemoryVaultChanges } from '../../../adapters/memory/memoryVaultChanges'
import { createSessionApp, freezeNote, NOTE_SEND_GUARD_MS, NOTE_SEND_TIMEOUT_MS, type FrozenNote, type NoteAdded, type PollState, type VaultErrorKind } from '../../../app/session'
import { LEAD_LOCK, NOTE_SEND_ABANDONED, NOTE_STORAGE_ANSWER, playingSceneKey, VaultError, type LocalState, type NoteOutbox, type QueuedNote, type TabLock, type VaultWriter } from '../../../ports'
import {
  AWAY_PLAYING_DEDUCED_LABEL,
  AWAY_PLAYING_LABEL,
  DETAILS_LABEL,
  NO_PLAYING_SCENE_LABEL,
  NOTE_FIELD_LABEL,
  NOTE_HOUSE_RULE,
  NOTE_SAVED,
  NOTE_SENDING,
  NOTE_WAITING_NETWORK,
  NOTE_WAITING_SEND,
  noteFailedLabel,
  PLAY_SCENE_LABEL,
  PLAYING_DEDUCED_TAG_LABEL,
  PLAYING_TAG_LABEL,
  READ_ONLY_LABEL,
  SEARCH_LABEL,
  STATUS_LINE,
  STORAGE_NOT_KEPT,
  TITLE_SEPARATOR,
  UNTITLED_SCENE_LABEL,
  VAULT_STATUS_TITLE,
} from '../../labels'
import { SessionPage } from './SessionPage'

// The notes bar under the reading (stories 3.14 and 3.4: the note is kept on the device, then sent). happy-dom computes no layout: these tests prove
// that the bar sits outside the scrolling reading, keeps the same nodes in every state, and that
// nothing writes the scroll position of the reading column (Allan checks the pixels on Pages).

const FIXTURE = join(import.meta.dirname, '../../../../fixtures/vault-exemple')
const ADV_NAME = "La Crypte d'Essai"
const ADV = `Aventures/${ADV_NAME}`
const JOURNAL = `${ADV}/Séances/02 - La crypte/Journal.md`
const PREP = `${ADV}/Séances/02 - La crypte/Préparation.md`
const SHEET = `${ADV}/Personnages/Grimm Forgeval.md`
const PLAYING_KEY = playingSceneKey(ADV_NAME, 2)
const CEMETERY = JSON.stringify({ part: 1, scene: 1, title: 'Le cimetière sous la lune' })
const DOOR = JSON.stringify({ part: 1, scene: 2, title: 'La porte scellée' })
const JOURNAL_HEAD = '---\ntype: journal\nseance: "02"\n---\n\n'
/** Journal of session 02 with only these lines after its properties. */
const journalWith =
  (...lines: string[]) =>
  (at: string) =>
    writeFile(join(at, JOURNAL), `${JOURNAL_HEAD}${lines.map((line) => `${line}\n`).join('')}`)

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

let dir = ''
let root: Root | null = null
afterEach(async () => {
  vi.useRealTimers()
  if (root) act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
  if (dir) await rm(dir, { recursive: true, force: true })
  dir = ''
})

/** Lets the pending promises and React updates run; `setImmediate` is never faked here. */
async function settle(task?: Promise<unknown>) {
  await act(async () => {
    await task
    for (let round = 0; round < 20; round += 1) await new Promise((resolve) => setImmediate(resolve))
  })
}

interface MountOptions {
  /** The lock of the tabs: a shared one already held makes this page a follower. */
  lock?: TabLock
  /** Scene marked as played before the page opens. */
  playing?: string
  /** Edits the copy of the vault before the page opens. */
  prepare?: (dir: string) => Promise<void>
  /** The outbox of the device. */
  outbox?: NoteOutbox
  /** The local state of this tab, in place of one shared with `otherTab`. */
  state?: LocalState
}

/** Waits for `gate`; fails as `offline` once `signal` aborts, as `fetch` does. */
async function held(gate: Promise<void> | null, signal?: AbortSignal) {
  if (!gate) return
  await new Promise<void>((resolve, reject) => {
    void gate.then(resolve)
    signal?.addEventListener('abort', () => reject(new VaultError('offline', 'aborted')))
  })
}

/** A writer over the copy of the vault that a test can make fail, lose its answer, or hold (until aborted). */
function controlledWriter(real: VaultWriter) {
  const control = {
    fail: null as VaultErrorKind | null,
    /** The write reaches the file, then its answer is lost (`offline`). */
    loseAnswer: false,
    /** Resolves the held writes; null lets them through. */
    gate: null as Promise<void> | null,
  }
  const writer = {
    createText: vi.fn(async (...args: Parameters<VaultWriter['createText']>) => {
      await control.gate
      return real.createText(...args)
    }),
    writeText: vi.fn(async (id: string, text: string, options?: { signal?: AbortSignal }) => {
      await held(control.gate, options?.signal)
      if (control.fail) throw new VaultError(control.fail, 'Détail brut de Google')
      await real.writeText(id, text)
      if (control.loseAnswer) throw new VaultError('offline', 'réponse perdue')
    }),
    markJournal: vi.fn(real.markJournal),
  }
  return { control, writer }
}

/** `SessionPage` on a copy of the example vault, synced on session 02, its reading at `scrollTop = 400`. */
async function mountedPage({ lock = createMemoryTabLock(), playing, prepare, outbox = createMemoryNoteOutbox(), state: ownState }: MountOptions = {}) {
  dir = await mkdtemp(join(tmpdir(), 'vault-notes-'))
  await cp(FIXTURE, dir, { recursive: true })
  await prepare?.(dir)
  const changes = createMemoryVaultChanges()
  const store = createMemoryLocalStore()
  const state = ownState ?? store.tab()
  if (playing) state.set(PLAYING_KEY, playing)
  const reader = localVaultReader(dir)
  const { control, writer } = controlledWriter(localVaultWriter(dir))
  const network = { online: true }
  const app = createSessionApp({
    auth: { getToken: async () => 'token', signIn: async () => {}, isSignedIn: () => true, invalidate: () => {} },
    vault: { ...reader, startPageToken: changes.startPageToken, listChanges: changes.listChanges },
    writer,
    outbox,
    cache: createMemoryFileCache(),
    state,
    lock,
    isOnline: () => network.online,
  })
  await app.sync(LOCAL_ROOT_ID)
  const polls: Promise<PollState>[] = []
  const poll = app.poll
  app.poll = (ref) => {
    const running = poll(ref)
    polls.push(running)
    return running
  }
  const addNote = vi.spyOn(app, 'addNote')

  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  act(() =>
    root?.render(
      <StrictMode>
        <SessionPage app={app} />
      </StrictMode>,
    ),
  )
  await settle()

  const column = container.querySelector('main')
  if (!column) throw new Error('no reading column')
  let scrollTop = 400
  const writes: number[] = []
  Object.defineProperty(column, 'scrollTop', {
    configurable: true,
    get: () => scrollTop,
    set: (value: number) => {
      writes.push(value)
      scrollTop = value
    },
  })
  const scrollTo = vi.fn()
  column.scrollTo = scrollTo

  const field = () => {
    const input = container.querySelector<HTMLInputElement>(`input[aria-label="${NOTE_FIELD_LABEL}"]`)
    if (!input) throw new Error('no notes field')
    return input
  }
  const bar = () => field().closest('div')?.parentElement as HTMLElement
  const header = column.previousElementSibling as HTMLElement
  return {
    /** Text of the status line above the reading, the last child of the header. */
    statusLine: () => header.children[2]?.querySelector('p')?.textContent ?? '',
    /** Opens « État du grimoire » and gives its text. */
    statusView() {
      const details = [...header.querySelectorAll('button')].find((b) => b.textContent === DETAILS_LABEL)
      act(() => details?.click())
      const view = [...container.querySelectorAll('section')].find((section) => section.querySelector('h2')?.textContent === VAULT_STATUS_TITLE)
      return view?.textContent ?? ''
    },
    column,
    field,
    bar,
    /** The status line of the bar, always present. */
    status: () => bar().querySelector('[role="status"]')?.textContent ?? null,
    /** Where the next note goes. */
    target: () => bar().querySelector('p[title]')?.textContent ?? '',
    control,
    writer,
    addNote,
    outbox,
    /** Cuts or brings back the network, as the browser says it. */
    setOnline(online: boolean) {
      network.online = online
      act(() => void window.dispatchEvent(new Event(online ? 'online' : 'offline')))
    },
    /** Waits for every note handed so far to be kept, then for its first send, then for the page to show it. */
    sends: () =>
      settle(
        Promise.all(
          addNote.mock.results.map(async ({ value }) => {
            const added = (await value) as NoteAdded
            if (added.status === 'queued') await added.result
          }),
        ),
      ),
    /** The notes handed to `app.addNote`, in order. */
    sent: () => addNote.mock.calls.map(([note]) => note as FrozenNote),
    /** Another tab of the same browser, sharing the local state. */
    otherTab: store.tab(),
    still: () => expect({ writes, scrollTo: scrollTo.mock.calls }).toEqual({ writes: [], scrollTo: [] }),
    journal: () => readFile(join(dir, JOURNAL), 'utf8'),
    type(value: string) {
      act(() => {
        const input = field()
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
    },
    /** The « Règle maison » toggle of the bar. */
    houseRule: () => bar().querySelector<HTMLButtonElement>('button[aria-pressed]') as HTMLButtonElement,
    /** Presses « n » on `target` (the body by default); true when the key was let through. */
    n(init: KeyboardEventInit = {}, target: Element = document.body) {
      let through = true
      act(() => void (through = target.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true, cancelable: true, ...init }))))
      return through
    },
    press(init: KeyboardEventInit = {}) {
      act(() => void field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init })))
    },
    /** Runs one background refresh after an edit of a sheet (or of `path`), as when the network comes back. */
    async refresh(
      path = SHEET,
      text = '---\ntype: personnage\nrole: pnj\nresume: Forgeron bourru.\n---\n# Grimm Forgeval\n',
    ): Promise<PollState> {
      await writeFile(join(dir, path), text)
      changes.push({ fileId: path, removed: false, parents: [path.slice(0, path.lastIndexOf('/'))] })
      const before = polls.length
      act(() => void window.dispatchEvent(new Event('online')))
      const result = await polls[before]
      await settle()
      return result
    },
  }
}

type Page = Awaited<ReturnType<typeof mountedPage>>

/** Lets the sends started in the background run to their end, for up to 5 s. */
async function until(done: () => Promise<boolean>) {
  const end = Date.now() + 5_000
  while (!(await done())) {
    if (Date.now() > end) throw new Error('never happened')
    await settle()
  }
}

/** A promise the test resolves itself. */
function deferred() {
  let resolve = () => {}
  const promise = new Promise<void>((done) => (resolve = done))
  return { promise, resolve }
}

/** The lines of the journal that carry `text`. */
const linesOf = async (page: Page, text: string) => (await page.journal()).split('\n').filter((line) => line.includes(` · ${text} ^`))

describe('SessionPage: the notes bar notes in session without moving the reading (story 3.14)', () => {
  it('Noter: the note kept, the field empty, focused and editable at once; « Envoi… » then « Noté. »; the line at the end of Journal.md', async () => {
    const page = await mountedPage({ playing: CEMETERY })
    const before = await page.journal()
    const nodes = [page.bar(), page.field(), page.bar().querySelector('[role="status"]')]
    act(() => page.field().focus())
    const held = deferred()
    page.control.gate = held.promise

    page.type('Ils fuient')
    page.press()
    // Read-only only while the note is being kept on the device.
    expect(page.status()).toBe(NOTE_SENDING)
    expect(page.field().readOnly).toBe(true)
    page.press()
    expect(page.addNote).toHaveBeenCalledTimes(1)
    await settle()
    expect((await page.outbox.list()).map((n) => n.text)).toEqual(['Ils fuient'])
    expect(page.field().value).toBe('')
    expect(page.field().readOnly).toBe(false)
    expect(page.status()).toBe(NOTE_SENDING)
    expect(document.activeElement).toBe(page.field())

    held.resolve()
    await page.sends()
    expect(page.status()).toBe(NOTE_SAVED)
    expect(page.field().value).toBe('')
    expect(document.activeElement).toBe(page.field())
    const [note] = page.sent()
    expect(await page.journal()).toBe(`${before}- ${note.time} · Le cimetière sous la lune · Ils fuient ^${note.id}\n`)
    expect(await page.outbox.list()).toEqual([])
    // Same nodes in every state: only texts and attributes changed, the status line stayed reserved.
    ;[page.bar(), page.field(), page.bar().querySelector('[role="status"]')].forEach((node, index) => expect(node).toBe(nodes[index]))
    page.still()
  })

  it('the next note can be typed while the first one is sent; its result no longer shows once Allan types', async () => {
    const page = await mountedPage()
    const held = deferred()
    page.control.gate = held.promise
    page.type('Un')
    page.press()
    await settle()
    page.type('Deu')
    expect(page.field().value).toBe('Deu')
    expect(page.status()).toBe('')
    held.resolve()
    await page.sends()
    expect(page.status()).toBe('')
    expect(page.field().value).toBe('Deu')
    expect(await linesOf(page, 'Un')).toHaveLength(1)
  })

  it('the bar sits outside the scrolling reading, after it', async () => {
    const page = await mountedPage()
    expect(page.column.contains(page.bar())).toBe(false)
    expect(page.column.nextElementSibling?.contains(page.bar())).toBe(true)
  })

  it('Rappel: the session and the scene played, which the bar follows; « hors scène » without one', async () => {
    const page = await mountedPage({ playing: CEMETERY })
    expect(page.target()).toBe('Séance 02 · rattaché à Le cimetière sous la lune')
    act(() => page.otherTab.set(PLAYING_KEY, DOOR))
    expect(page.target()).toBe('Séance 02 · rattaché à La porte scellée')
    page.type('Derrière la porte')
    page.press()
    await page.sends()
    expect(page.sent()[0]).toMatchObject({ scene: 'La porte scellée', session: { sessionNumber: 2, sessionFolder: '02 - La crypte' } })
  })

  it('Rappel: « hors scène » when no scene is played, and the note says so', async () => {
    const page = await mountedPage({ prepare: journalWith() })
    expect(page.target()).toBe('Séance 02 · hors scène')
    page.type('Pause')
    page.press()
    await page.sends()
    expect(await linesOf(page, 'Pause')).toEqual([expect.stringContaining(' · (hors scène) · Pause ^')])
  })

  it('Rappel: the scene title as the journal writes it; an empty title reads « hors scène »', async () => {
    const page = await mountedPage({
      playing: JSON.stringify({ part: 1, scene: 2, title: '' }),
      prepare: async (at) => {
        const path = join(at, PREP)
        await writeFile(path, (await readFile(path, 'utf8')).replace('## La porte scellée', '##'))
      },
    })
    // The untitled scene is the one played: its outline step carries the « en cours » badge.
    const step = [...document.querySelectorAll('nav li')].find((item) => item.textContent?.includes(PLAYING_TAG_LABEL))
    expect(step?.textContent).toContain(UNTITLED_SCENE_LABEL)
    expect(page.target()).toBe('Séance 02 · hors scène')
    act(() => page.otherTab.set(PLAYING_KEY, JSON.stringify({ part: 1, scene: 1, title: 'Le cimetière sous la lune' })))
    expect(page.target()).toBe('Séance 02 · rattaché à Le cimetière sous la lune')
  })

  it('Rappel: « · » in a scene title reads « – », as in the journal', async () => {
    const page = await mountedPage({
      playing: JSON.stringify({ part: 1, scene: 2, title: 'Avant · après' }),
      prepare: async (at) => {
        const path = join(at, PREP)
        await writeFile(path, (await readFile(path, 'utf8')).replace('## La porte scellée', '## Avant · après'))
      },
    })
    expect(page.target()).toBe('Séance 02 · rattaché à Avant – après')
  })

  it.each<[VaultErrorKind, string]>([
    ['offline', NOTE_WAITING_NETWORK],
    ['auth-expired', NOTE_WAITING_SEND],
    ['rate-limited', NOTE_WAITING_SEND],
    ['not-found', NOTE_WAITING_SEND],
    ['forbidden', NOTE_WAITING_SEND],
  ])('Échec %s: the bar empties, the note waits on the device, « %s »', async (kind, label) => {
    const page = await mountedPage()
    const before = await page.journal()
    page.control.fail = kind
    page.type('Ils fuient')
    page.press()
    await page.sends()
    expect(page.status()).toBe(label)
    expect(page.field().value).toBe('')
    expect(page.field().readOnly).toBe(false)
    expect(page.field().disabled).toBe(false)
    expect(await page.journal()).toBe(before)
    expect((await page.outbox.list()).map((n) => n.text)).toEqual(['Ils fuient'])
    page.still()
  })

  it('Hors ligne: three notes kept, nothing written; they go, in order and once, when the network returns', async () => {
    const page = await mountedPage({ playing: CEMETERY })
    const before = await page.journal()
    page.setOnline(false)
    for (const text of ['Un', 'Deux', 'Trois']) {
      page.type(text)
      page.press()
      await page.sends()
      expect(page.status()).toBe(NOTE_WAITING_NETWORK)
      expect(page.field().value).toBe('')
    }
    expect(page.writer.writeText).not.toHaveBeenCalled()
    expect(await page.journal()).toBe(before)

    page.setOnline(true)
    await until(async () => (await page.outbox.list()).length === 0)
    const lines = page.sent().map((n) => `- ${n.time} · Le cimetière sous la lune · ${n.text} ^${n.id}\n`)
    expect(await page.journal()).toBe(before + lines.join(''))
    page.still()
  })

  it('Stockage illisible: the outbox fails during the send; « Gardé, envoi en attente. », never the network', async () => {
    const outbox = createMemoryNoteOutbox()
    const page = await mountedPage({ outbox })
    vi.spyOn(outbox, 'list').mockRejectedValueOnce(new Error('IndexedDB'))
    page.type('Ils fuient')
    page.press()
    await page.sends()
    expect(page.status()).toBe(NOTE_WAITING_SEND)
    expect(page.field().value).toBe('')
  })

  it('Stockage indisponible: the text stays with its reason; Enter keeps the very same note', async () => {
    const outbox = createMemoryNoteOutbox()
    vi.spyOn(outbox, 'add').mockRejectedValueOnce(new Error('QuotaExceededError'))
    const page = await mountedPage({ outbox })
    page.type('Ils fuient')
    page.press()
    await page.sends()
    expect(page.status()).toBe(noteFailedLabel('storage'))
    expect(page.field().value).toBe('Ils fuient')
    expect(page.field().readOnly).toBe(false)
    expect(page.writer.writeText).not.toHaveBeenCalled()

    page.press()
    await page.sends()
    expect(page.status()).toBe(NOTE_SAVED)
    expect(page.field().value).toBe('')
    const [first, again] = page.sent()
    expect(again).toBe(first)
    // Nothing kept: the note goes to the scene deduced from the last note of the journal.
    expect(await linesOf(page, 'Ils fuient')).toEqual([`- ${first.time} · La salle du gardien · Ils fuient ^${first.id}`])
  })

  it('Stockage indisponible puis saisie: one character typed clears the failure; Enter now keeps a new note, with the scene of the new Enter', async () => {
    const outbox = createMemoryNoteOutbox()
    vi.spyOn(outbox, 'add').mockRejectedValueOnce(new Error('QuotaExceededError'))
    const page = await mountedPage({ outbox, playing: CEMETERY })
    page.type('Ils fuient')
    page.press()
    await page.sends()
    page.type('Ils fuient vite')
    expect(page.status()).toBe('')
    act(() => page.otherTab.set(PLAYING_KEY, DOOR))
    page.press()
    await page.sends()
    const [first, second] = page.sent()
    expect(second.id).not.toBe(first.id)
    expect(second).toMatchObject({ text: 'Ils fuient vite', scene: 'La porte scellée' })
    expect(await linesOf(page, 'Ils fuient')).toEqual([])
    expect(await linesOf(page, 'Ils fuient vite')).toHaveLength(1)
  })

  it('Réponse perdue: the line had landed; the next send finds it, forgets the note, and writes no second line', async () => {
    const page = await mountedPage({ playing: CEMETERY })
    page.control.loseAnswer = true
    page.type('Ils fuient')
    page.press()
    await page.sends()
    expect(page.status()).toBe(NOTE_WAITING_NETWORK)
    expect(await page.outbox.list()).toHaveLength(1)

    page.control.loseAnswer = false
    page.setOnline(true)
    await until(async () => (await page.outbox.list()).length === 0)
    const [first] = page.sent()
    expect(await linesOf(page, 'Ils fuient')).toEqual([`- ${first.time} · Le cimetière sous la lune · Ils fuient ^${first.id}`])
  })

  it('Sans réponse: « Gardé, en attente du réseau. » after 20 s, the write aborted; the next note goes, with it', async () => {
    const page = await mountedPage()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const held = deferred()
    page.control.gate = held.promise
    page.type('Bloquée')
    page.press()
    await settle()
    expect(page.status()).toBe(NOTE_SENDING)
    expect(page.field().value).toBe('')
    // Drive answers again: the write held stays held until aborted, the next ones go.
    page.control.gate = null
    await act(() => vi.advanceTimersByTimeAsync(NOTE_SEND_TIMEOUT_MS))
    await page.sends()
    expect(page.status()).toBe(NOTE_WAITING_NETWORK)

    page.type('Suivante')
    page.press()
    await page.sends()
    expect(page.status()).toBe(NOTE_SAVED)
    // The aborted write never lands, even once Drive would have answered.
    held.resolve()
    await settle()
    expect(await linesOf(page, 'Bloquée')).toHaveLength(1)
    expect(await linesOf(page, 'Suivante')).toHaveLength(1)
    // Read back, but kept on the device for 2 min after the aborted write (C5), then forgotten.
    expect(await page.outbox.list()).toHaveLength(2)
    const real = Date.now.bind(Date)
    const start = real()
    vi.spyOn(Date, 'now').mockImplementation(() => start + NOTE_SEND_GUARD_MS + (real() - start))
    page.setOnline(true)
    await until(async () => (await page.outbox.list()).length === 0)
    expect(await linesOf(page, 'Bloquée')).toHaveLength(1)
    expect(await linesOf(page, 'Suivante')).toHaveLength(1)
    vi.restoreAllMocks()
    page.still()
  })

  it('Vide: Enter on an empty or blank bar sends nothing; Shift+Enter and a composing Enter neither', async () => {
    const page = await mountedPage()
    page.press()
    page.type('   ')
    page.press()
    page.type('Texte')
    page.press({ shiftKey: true })
    page.press({ isComposing: true })
    await settle()
    expect(page.addNote).not.toHaveBeenCalled()
    expect(page.status()).toBe('')
    expect(page.field().value).toBe('Texte')
  })

  it('Autre onglet: a follower tab has the bar disabled with its message, and never writes', async () => {
    const lock = createMemoryTabLock()
    lock.acquire(LEAD_LOCK, { onLead: () => {}, onWait: () => {} })
    const page = await mountedPage({ lock })
    expect(page.field().disabled).toBe(true)
    expect(page.status()).toBe(READ_ONLY_LABEL)
    page.type('Interdit')
    page.press()
    await page.sends()
    expect(page.addNote).not.toHaveBeenCalled()
    expect(page.writer.writeText).not.toHaveBeenCalled()
    expect(page.writer.createText).not.toHaveBeenCalled()
  })

  it('Autre onglet: while the role is unknown, the bar is disabled without a message', async () => {
    const page = await mountedPage({ lock: { acquire: () => () => {} } })
    expect(page.field().disabled).toBe(true)
    expect(page.status()).toBe('')
    page.press()
    await page.sends()
    expect(page.addNote).not.toHaveBeenCalled()
  })

  it('Lecture immobile: typing, sending, success, failure and a refresh never write scrollTop; the text survives the refresh', async () => {
    const page = await mountedPage({ playing: CEMETERY })
    const held = deferred()
    page.control.gate = held.promise
    page.type('Un')
    page.press()
    page.still()
    held.resolve()
    await page.sends()
    page.control.gate = null
    page.control.fail = 'rate-limited'
    page.type('Deux')
    page.press()
    await page.sends()
    expect(page.status()).toBe(NOTE_WAITING_SEND)
    page.type('Trois en cours')

    expect(await page.refresh()).toMatchObject({ status: 'ok' })

    expect(page.field().value).toBe('Trois en cours')
    expect(await linesOf(page, 'Un')).toHaveLength(1)
    page.still()
  })
})

describe('SessionPage: the waiting notes in the status line (story 3.15)', () => {
  const MINUTE = 60_000
  const UP_TO_DATE = STATUS_LINE.upToDate
  /** A note of session 02 that entered the outbox at `queuedAt`. */
  const waiting = (text: string, queuedAt: number): QueuedNote => ({
    ...freezeNote({
      session: { adventure: ADV_NAME, sessionNumber: 2, sessionFolder: '02 - La crypte' },
      scene: null,
      text,
      now: new Date(queuedAt),
    }),
    queuedAt,
  })

  /** Waits for the first sync of the page to end. */
  const synced = (page: Page) => until(async () => page.statusLine() !== STATUS_LINE.refreshing)

  it('Hors ligne: the notes wait for the network; counted once the oldest has waited 5 min; both gone once it is read back', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    const page = await mountedPage({ playing: CEMETERY })
    await synced(page)
    expect(page.statusLine()).toBe(UP_TO_DATE)
    page.setOnline(false)
    expect(page.statusLine()).toBe(STATUS_LINE.offline)
    page.type('Un')
    page.press()
    await page.sends()
    expect(page.statusLine()).toBe('Le grimoire est hors de portée : tes notes attendent le retour du réseau.')

    await act(() => vi.advanceTimersByTimeAsync(4 * MINUTE + 50_000))
    await settle()
    expect(page.statusLine()).toBe(STATUS_LINE.offlineNotes)
    await act(() => vi.advanceTimersByTimeAsync(MINUTE))
    await settle()
    expect(page.statusLine()).toBe('1 note en attente · Le grimoire est hors de portée.')

    page.type('Deux')
    page.press()
    await page.sends()
    expect(page.statusLine()).toBe('2 notes en attente · Le grimoire est hors de portée.')

    page.setOnline(true)
    await until(async () => (await page.outbox.list()).length === 0)
    await settle()
    expect(page.statusLine()).toBe(UP_TO_DATE)
    page.still()
  })

  it('Refus: the browser said no to keeping the outbox; one more point to check, in « État du grimoire »', async () => {
    const page = await mountedPage({ outbox: createMemoryNoteOutbox([], 'refused') })
    await synced(page)
    expect(page.statusLine()).toBe(UP_TO_DATE)
    page.type('Un')
    page.press()
    await page.sends()
    expect(page.statusLine()).toBe('1 point à vérifier')
    expect(page.statusView()).toContain(STORAGE_NOT_KEPT)
    page.still()
  })

  it.each(['granted', 'unsupported'] as const)('Accepté, inconnu: %s gives no point to check', async (answer) => {
    const page = await mountedPage({ outbox: createMemoryNoteOutbox([], answer) })
    await synced(page)
    page.type('Un')
    page.press()
    await page.sends()
    expect(page.statusLine()).toBe(UP_TO_DATE)
    expect(page.statusView()).not.toContain(STORAGE_NOT_KEPT)
  })

  it('Suiveur: a tab that does not lead shows neither the sentence nor the count', async () => {
    const lock = createMemoryTabLock()
    lock.acquire(LEAD_LOCK, { onLead: () => {}, onWait: () => {} })
    const outbox = createMemoryNoteOutbox([waiting('Ancienne', Date.now() - 10 * MINUTE)])
    const page = await mountedPage({ lock, outbox })
    await synced(page)
    expect(page.statusLine()).toBe(UP_TO_DATE)
    page.setOnline(false)
    await settle()
    expect(page.statusLine()).toBe(STATUS_LINE.offline)
    expect(await page.outbox.list()).toHaveLength(1)
  })
})

describe('SessionPage: the house-rule mark and the « n » shortcut (story 3.5)', () => {
  const toggle = (page: Page) => act(() => page.houseRule().click())

  it('Ctrl+Entrée, Cmd+Entrée, bouton: those lines end with #regle-maison, an Enter alone does not; the toggle goes off once kept', async () => {
    const page = await mountedPage({ playing: CEMETERY })
    const before = await page.journal()
    const nodes = [page.bar(), page.field(), page.houseRule()]
    expect(page.houseRule().textContent).toBe(NOTE_HOUSE_RULE)
    expect(page.houseRule().getAttribute('aria-pressed')).toBe('false')

    page.type('Critique sur 19')
    page.press({ ctrlKey: true })
    await page.sends()
    expect(page.houseRule().getAttribute('aria-pressed')).toBe('false')

    toggle(page)
    expect(page.houseRule().getAttribute('aria-pressed')).toBe('true')
    expect(document.activeElement).toBe(page.field())
    page.type('Repos court en 10 min')
    page.press()
    await page.sends()
    expect(page.houseRule().getAttribute('aria-pressed')).toBe('false')

    page.type('Cmd sur Mac')
    page.press({ metaKey: true })
    await page.sends()
    page.type('Vraiment sans')
    page.press()
    await page.sends()

    const [a, b, c, d] = page.sent()
    expect([a, b, c, d].map((n) => n.houseRule)).toEqual([true, true, true, undefined])
    const line = (n: FrozenNote, tag: string) => `- ${n.time} · Le cimetière sous la lune · ${n.text}${tag} ^${n.id}\n`
    const marked = ' #regle-maison'
    expect(await page.journal()).toBe(before + line(a, marked) + line(b, marked) + line(c, marked) + line(d, ''))
    ;[page.bar(), page.field(), page.houseRule()].forEach((node, index) => expect(node).toBe(nodes[index]))
    page.still()
  })

  it('Bouton avant la saisie: « Noté. » of the previous note stays shown, and the next note is marked', async () => {
    const page = await mountedPage()
    page.type('Un')
    page.press()
    await page.sends()
    expect(page.status()).toBe(NOTE_SAVED)
    toggle(page)
    expect(page.houseRule().getAttribute('aria-pressed')).toBe('true')
    expect(page.status()).toBe(NOTE_SAVED)
    page.type('Deux')
    page.press()
    await page.sends()
    expect(page.sent()[1].houseRule).toBe(true)
    page.still()
  })

  it('Bouton pendant l’envoi: « Envoi… » then the result of the previous note still show', async () => {
    const page = await mountedPage()
    const held = deferred()
    page.control.gate = held.promise
    page.type('Un')
    page.press()
    await settle()
    expect(page.status()).toBe(NOTE_SENDING)
    toggle(page)
    expect(page.status()).toBe(NOTE_SENDING)
    held.resolve()
    await page.sends()
    expect(page.status()).toBe(NOTE_SAVED)
    page.still()
  })

  it('Vide: Ctrl+Enter on an empty or blank bar sends nothing', async () => {
    const page = await mountedPage()
    page.press({ ctrlKey: true })
    page.type('   ')
    page.press({ metaKey: true })
    await settle()
    expect(page.addNote).not.toHaveBeenCalled()
  })

  it('Hors ligne: a marked note waits, then its line carries the mark once the network returns', async () => {
    const page = await mountedPage()
    page.setOnline(false)
    toggle(page)
    page.type('Hors ligne')
    page.press()
    await page.sends()
    expect(page.status()).toBe(NOTE_WAITING_NETWORK)
    expect(page.houseRule().getAttribute('aria-pressed')).toBe('false')
    expect((await page.outbox.list()).map((n) => n.houseRule)).toEqual([true])
    page.setOnline(true)
    await until(async () => (await page.outbox.list()).length === 0)
    expect(await linesOf(page, 'Hors ligne #regle-maison')).toHaveLength(1)
    page.still()
  })

  it('Stockage indisponible: text and toggle stay; Enter keeps the very same marked note', async () => {
    const outbox = createMemoryNoteOutbox()
    vi.spyOn(outbox, 'add').mockRejectedValueOnce(new Error('QuotaExceededError'))
    const page = await mountedPage({ outbox })
    toggle(page)
    page.type('Ils fuient')
    page.press()
    await page.sends()
    expect(page.status()).toBe(noteFailedLabel('storage'))
    expect(page.field().value).toBe('Ils fuient')
    expect(page.houseRule().getAttribute('aria-pressed')).toBe('true')
    page.press()
    await page.sends()
    const [first, again] = page.sent()
    expect(again).toBe(first)
    expect(first.houseRule).toBe(true)
    expect(page.houseRule().getAttribute('aria-pressed')).toBe('false')
    expect(await linesOf(page, 'Ils fuient #regle-maison')).toHaveLength(1)
    page.still()
  })

  it('Stockage indisponible after Ctrl+Enter: the toggle stays off, Enter keeps the very same marked note', async () => {
    const outbox = createMemoryNoteOutbox()
    vi.spyOn(outbox, 'add').mockRejectedValueOnce(new Error('QuotaExceededError'))
    const page = await mountedPage({ outbox })
    page.type('Ils fuient')
    page.press({ ctrlKey: true })
    await page.sends()
    expect(page.houseRule().getAttribute('aria-pressed')).toBe('false')
    page.press()
    await page.sends()
    const [first, again] = page.sent()
    expect(again).toBe(first)
    expect(first.houseRule).toBe(true)
    page.still()
  })

  it.each([
    ['the toggle', (page: Page) => (toggle(page), page.press())],
    ['Ctrl+Enter', (page: Page) => page.press({ ctrlKey: true })],
  ])('Marque changée: after a failure without the mark, %s makes a new marked note', async (_, mark) => {
    const outbox = createMemoryNoteOutbox()
    vi.spyOn(outbox, 'add').mockRejectedValueOnce(new Error('QuotaExceededError'))
    const page = await mountedPage({ outbox })
    page.type('Ils fuient')
    page.press()
    await page.sends()
    expect(page.status()).toBe(noteFailedLabel('storage'))
    mark(page)
    await page.sends()
    const [first, second] = page.sent()
    expect(first.houseRule).toBeUndefined()
    expect(second.id).not.toBe(first.id)
    expect(second.houseRule).toBe(true)
    expect(await page.journal()).not.toContain(first.id)
    expect(await linesOf(page, 'Ils fuient #regle-maison')).toHaveLength(1)
    page.still()
  })

  it('« n »: the focus goes to the field, no « n » written, the reading and the open card stay', async () => {
    const page = await mountedPage()
    page.statusView()
    const card = () => [...document.querySelectorAll('section')].find((section) => section.querySelector('h2')?.textContent === VAULT_STATUS_TITLE)
    expect(card()).toBeDefined()
    act(() => document.body.focus())
    expect(page.n()).toBe(false)
    expect(document.activeElement).toBe(page.field())
    expect(page.field().value).toBe('')
    expect(card()).toBeDefined()
    page.still()
  })

  it('« n » in a text field is a letter: the notes bar and the search', async () => {
    const page = await mountedPage()
    act(() => page.field().focus())
    expect(page.n({}, page.field())).toBe(true)
    act(() => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true })))
    const search = document.querySelector<HTMLInputElement>(`input[aria-label="${SEARCH_LABEL}"]`)
    if (!search) throw new Error('no search field')
    act(() => search.focus())
    expect(page.n({}, search)).toBe(true)
    expect(document.activeElement).toBe(search)
  })

  it.each(['ctrlKey', 'altKey', 'metaKey', 'shiftKey'])('« n » with %s does nothing', async (modifier) => {
    const page = await mountedPage()
    act(() => document.body.focus())
    expect(page.n({ [modifier]: true })).toBe(true)
    expect(document.activeElement).not.toBe(page.field())
  })

  it('« n » in a tab that does not lead does nothing; nor do the toggle and Ctrl+Enter', async () => {
    const lock = createMemoryTabLock()
    lock.acquire(LEAD_LOCK, { onLead: () => {}, onWait: () => {} })
    const page = await mountedPage({ lock })
    expect(page.n()).toBe(true)
    expect(document.activeElement).not.toBe(page.field())
    expect(page.houseRule().disabled).toBe(true)
    page.type('Interdit')
    page.press({ ctrlKey: true })
    await page.sends()
    expect(page.addNote).not.toHaveBeenCalled()
  })
})

describe('SessionPage: the scene being played deduced from the last note (story 3.6)', () => {
  /** The outline step that carries the badge, and the badge itself. */
  const badge = () => document.querySelector('nav li [aria-current="step"]')
  const tag = () => badge()?.lastElementChild?.lastElementChild?.textContent ?? null
  const playButton = () => [...document.querySelectorAll('button')].find((b) => b.textContent === PLAY_SCENE_LABEL) as HTMLButtonElement
  /** Text of the « tu lis ailleurs » reminder, empty when hidden. */
  const reminder = (page: Page) => page.column.previousElementSibling?.children[1]?.querySelector('p')?.textContent ?? ''

  it('Déduite: the scene of the last note is played, with the mention, and nothing is kept on the device', async () => {
    const page = await mountedPage()
    expect(badge()?.textContent).toContain('La salle du gardien')
    expect(tag()).toBe(PLAYING_DEDUCED_TAG_LABEL)
    expect(page.target()).toBe('Séance 02 · rattaché à La salle du gardien')
    expect(page.otherTab.get(PLAYING_KEY)).toBeNull()
    page.still()
  })

  it('Rappel: reading another scene, the reminder says the scene is deduced', async () => {
    // happy-dom measures every scene at the top: the reading is on the last scene.
    const page = await mountedPage({ prepare: journalWith('- 20:41 · Le cimetière sous la lune · Des rats. ^nk1') })
    expect(reminder(page)).toBe(`Tu lis la Scène 3${AWAY_PLAYING_DEDUCED_LABEL}Scène 1${TITLE_SEPARATOR}Le cimetière sous la lune`)
    act(() => page.otherTab.set(PLAYING_KEY, CEMETERY))
    expect(reminder(page)).toBe(`Tu lis la Scène 3${AWAY_PLAYING_LABEL}Scène 1${TITLE_SEPARATOR}Le cimetière sous la lune`)
    page.still()
  })

  it('Confirmer: « ▶ Jouer » stays offered on the deduced scene; a click keeps it, and the mention goes', async () => {
    const page = await mountedPage()
    expect(playButton().getAttribute('aria-hidden')).toBeNull()
    expect(playButton().disabled).toBe(false)
    act(() => playButton().click())
    expect(tag()).toBe(PLAYING_TAG_LABEL)
    expect(playButton().getAttribute('aria-hidden')).toBe('true')
    expect(JSON.parse(page.otherTab.get(PLAYING_KEY)!)).toMatchObject({ part: 2, scene: 1, title: 'La salle du gardien' })
    page.still()
  })

  it('Stockage indisponible: « ▶ Jouer » on the deduced scene still keeps it for the visit, and the mention goes', async () => {
    const real = window.localStorage
    const refuse = () => {
      throw new Error('SecurityError')
    }
    Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: refuse, setItem: refuse } })
    try {
      await mountedPage({ state: createLocalStorageState() })
      expect(tag()).toBe(PLAYING_DEDUCED_TAG_LABEL)
      act(() => playButton().click())
      expect(tag()).toBe(PLAYING_TAG_LABEL)
      expect(playButton().getAttribute('aria-hidden')).toBe('true')
    } finally {
      Object.defineProperty(window, 'localStorage', { configurable: true, value: real })
    }
  })

  it('Nouvelle note: after a refresh, the deduced scene follows the new last note', async () => {
    const page = await mountedPage()
    await until(async () => page.statusLine() !== STATUS_LINE.refreshing)
    const text = `${await page.journal()}- 22:10 · La porte scellée · On revient en arrière. ^nk9\n`
    expect(await page.refresh(JOURNAL, text)).toMatchObject({ status: 'ok' })
    expect(badge()?.textContent).toContain('La porte scellée')
    expect(tag()).toBe(PLAYING_DEDUCED_TAG_LABEL)
    expect(page.otherTab.get(PLAYING_KEY)).toBeNull()
    page.still()
  })

  it('Gardée introuvable: a kept scene gone from the preparation prevents the deduction', async () => {
    await mountedPage({ playing: JSON.stringify({ part: 9, scene: 1, title: 'Disparue' }) })
    expect(badge()).toBeNull()
    expect(document.body.textContent).toContain(NO_PLAYING_SCENE_LABEL)
  })

  it('Hors scène, titre inconnu: no scene, the notes before are not read', async () => {
    await mountedPage({ prepare: journalWith('- 20:41 · La porte scellée · A. ^nk1', '- 20:42 · Une scène disparue · B. ^nk2') })
    expect(badge()).toBeNull()
    expect(document.body.textContent).toContain(NO_PLAYING_SCENE_LABEL)
  })

  it('Suiveur: a following tab shows the deduced scene; « ▶ Jouer » is disabled', async () => {
    const lock = createMemoryTabLock()
    lock.acquire(LEAD_LOCK, { onLead: () => {}, onWait: () => {} })
    const page = await mountedPage({ lock })
    expect(tag()).toBe(PLAYING_DEDUCED_TAG_LABEL)
    expect(playButton().disabled).toBe(true)
    expect(page.otherTab.get(PLAYING_KEY)).toBeNull()
  })
})

describe('SessionPage: the status line tells the truth about the outbox (story « La ligne d’état dit vrai »)', () => {
  const MINUTE = 60_000
  const synced = (page: Page) => until(async () => page.statusLine() !== STATUS_LINE.refreshing)

  it('Envoi, file en panne: « Gardé, envoi en attente. » in the bar, the storage sentence in the line, offline too; File relue: the usual line', async () => {
    const outbox = createMemoryNoteOutbox()
    const page = await mountedPage({ outbox })
    await synced(page)
    const list = vi.spyOn(outbox, 'list').mockRejectedValue(new Error('IndexedDB'))
    page.type('Ils fuient')
    page.press()
    await page.sends()
    await settle()
    expect(page.status()).toBe(NOTE_WAITING_SEND)
    expect(page.statusLine()).toBe(STATUS_LINE.storageUnreadable)
    page.setOnline(false)
    await settle()
    expect(page.statusLine()).toBe(STATUS_LINE.storageUnreadable)

    list.mockRestore()
    page.setOnline(true)
    await until(async () => (await outbox.list()).length === 0)
    await settle()
    expect(page.statusLine()).toBe(STATUS_LINE.upToDate)
    expect(page.status()).toBe(NOTE_SAVED)
  })

  it('Note non gardée: the bar tells the failure; the outbox reads, so the line stays as usual', async () => {
    const outbox = createMemoryNoteOutbox()
    vi.spyOn(outbox, 'add').mockRejectedValueOnce(new Error('QuotaExceededError'))
    const page = await mountedPage({ outbox })
    await synced(page)
    page.type('Ils fuient')
    page.press()
    await page.sends()
    await settle()
    expect(page.status()).toBe(noteFailedLabel('storage'))
    expect(page.statusLine()).toBe(STATUS_LINE.upToDate)
  })

  /** A note for a session folder the vault lacks: it stays in the outbox, sends or not. */
  const stuck = (): QueuedNote => ({
    ...freezeNote({ session: { adventure: ADV_NAME, sessionNumber: 9, sessionFolder: '09 - Nulle part' }, scene: null, text: 'Égarée', now: new Date() }),
    queuedAt: Date.now(),
  })

  it('Refus puis rechargement: the refusal kept on the device shows at start-up while notes wait, without asking again', async () => {
    const state = createMemoryLocalStore().tab()
    state.set(NOTE_STORAGE_ANSWER, 'refused')
    const outbox = createMemoryNoteOutbox([stuck()], 'refused')
    const persist = vi.spyOn(outbox, 'persist')
    const page = await mountedPage({ outbox, state })
    await synced(page)
    expect(page.statusLine()).toBe('1 point à vérifier')
    expect(page.statusView()).toContain(STORAGE_NOT_KEPT)
    expect(persist).not.toHaveBeenCalled()
  })

  it('Refus puis rechargement, file vide: no point to check', async () => {
    const state = createMemoryLocalStore().tab()
    state.set(NOTE_STORAGE_ANSWER, 'refused')
    const page = await mountedPage({ outbox: createMemoryNoteOutbox([], 'refused'), state })
    await synced(page)
    expect(page.statusLine()).toBe(STATUS_LINE.upToDate)
  })

  it('Notes relues pendant la garde: a note read back but kept on the device is never counted, even after 5 min', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    const state = createMemoryLocalStore().tab()
    // An abort dated ahead: the guard stays on past the 5 min, so the note never leaves the device here.
    state.set(NOTE_SEND_ABANDONED, String(Date.now() + 10 * MINUTE))
    const page = await mountedPage({ state })
    await synced(page)
    page.type('Relue')
    page.press()
    await page.sends()
    expect(page.status()).toBe(NOTE_SAVED)
    expect(await page.outbox.list()).toHaveLength(1)
    await act(() => vi.advanceTimersByTimeAsync(6 * MINUTE))
    await settle()
    const [kept] = await page.outbox.list()
    expect(Date.now() - kept.queuedAt).toBeGreaterThan(5 * MINUTE)
    expect(page.statusLine()).toBe(STATUS_LINE.upToDate)
  })

  it('Barre rattrapée: « Gardé, en attente du réseau. » becomes « Noté. » once a later pass reads the note back', async () => {
    const page = await mountedPage()
    await synced(page)
    page.setOnline(false)
    page.type('Hors ligne')
    page.press()
    await page.sends()
    expect(page.status()).toBe(NOTE_WAITING_NETWORK)
    page.setOnline(true)
    await until(async () => (await page.outbox.list()).length === 0)
    await settle()
    expect(page.status()).toBe(NOTE_SAVED)
  })

  it('Autre note prise entre-temps: the note read back later never takes the bar from the note taken after it', async () => {
    const outbox = createMemoryNoteOutbox()
    const page = await mountedPage({ outbox })
    await synced(page)
    page.setOnline(false)
    page.type('Première')
    page.press()
    await page.sends()
    expect(page.status()).toBe(NOTE_WAITING_NETWORK)
    // The second note is taken, but the device cannot keep it: the bar tells its failure.
    vi.spyOn(outbox, 'add').mockRejectedValueOnce(new Error('QuotaExceededError'))
    page.type('Seconde')
    page.press()
    await page.sends()
    expect(page.status()).toBe(noteFailedLabel('storage'))
    page.setOnline(true)
    await until(async () => (await outbox.list()).length === 0)
    await settle()
    expect(await linesOf(page, 'Première')).toHaveLength(1)
    expect(page.status()).toBe(noteFailedLabel('storage'))
    expect(page.field().value).toBe('Seconde')
  })
})
