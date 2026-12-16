// @vitest-environment happy-dom
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { act, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { LOCAL_ROOT_ID, localVaultReader } from '../../../adapters/local/localVaultReader'
import { createMemoryFileCache } from '../../../adapters/memory/memoryFileCache'
import { createMemoryLocalState } from '../../../adapters/memory/memoryLocalState'
import { createMemoryNoteOutbox } from '../../../adapters/memory/memoryNoteOutbox'
import { createMemoryTabLock } from '../../../adapters/memory/memoryTabLock'
import { createMemoryVaultChanges } from '../../../adapters/memory/memoryVaultChanges'
import { createSessionApp, type PollState } from '../../../app/session'
import { BACK_TO_LIST_LABEL, DETAILS_LABEL, SEARCH_LABEL, VAULT_STATUS_TITLE } from '../../labels'
import { SessionPage } from './SessionPage'

// The card open in the panel across a refresh: kept while the vault keeps it, whatever its kind
// (an entity, a session, a rule, a note, « État du grimoire »), closed as a dropped sheet when it leaves.
// happy-dom computes no layout: these tests prove that nothing writes the scroll position of the reading.

const FIXTURE = join(import.meta.dirname, '../../../../fixtures/vault-exemple')
const ADV = "Aventures/La Crypte d'Essai"
const SESSION_01 = `${ADV}/Séances/01 - L'arrivée/Préparation.md`
const RULE = 'Grimoire/Attaque surprise.md'
const JOURNAL_02 = `${ADV}/Séances/02 - La crypte/Journal.md`

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

let dir = ''
let root: Root | null = null
afterEach(async () => {
  if (root) act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
  if (dir) await rm(dir, { recursive: true, force: true })
  dir = ''
})

async function settle(task?: Promise<unknown>) {
  await act(async () => {
    await task
    for (let round = 0; round < 10; round += 1) await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/** `SessionPage` on a copy of the example vault, synced on session 02, its reading column at `scrollTop = 400`. */
async function mountedPage() {
  dir = await mkdtemp(join(tmpdir(), 'vault-'))
  await cp(FIXTURE, dir, { recursive: true })
  const changes = createMemoryVaultChanges()
  const reader = localVaultReader(dir)
  const app = createSessionApp({
    outbox: createMemoryNoteOutbox(),
    auth: { getToken: async () => 'token', signIn: async () => {}, isSignedIn: () => true, invalidate: () => {} },
    vault: { ...reader, startPageToken: changes.startPageToken, listChanges: changes.listChanges },
    cache: createMemoryFileCache(),
    state: createMemoryLocalState(),
    lock: createMemoryTabLock(),
    isOnline: () => true,
  })
  await app.sync(LOCAL_ROOT_ID)
  const polls: Promise<PollState>[] = []
  // The page syncs once more when it mounts; a refresh during that sync only answers `busy`.
  const syncs: Promise<unknown>[] = []
  const sync = app.sync
  app.sync = (ref) => {
    const running = sync(ref)
    syncs.push(running)
    return running
  }
  const poll = app.poll
  app.poll = (ref) => {
    const running = poll(ref)
    polls.push(running)
    return running
  }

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
  // A slow machine may still be in the mount sync: wait for it, so that refreshes run.
  await settle(Promise.all(syncs))
  const column = container.querySelector('main')
  if (!column) throw new Error('no reading column')
  expect(column.textContent).toContain('Le cimetière sous la lune')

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
  column.scrollTo = () => writes.push(-1)

  const bar = () => document.querySelector<HTMLElement>(`[role="dialog"][aria-label="${SEARCH_LABEL}"]`)
  const field = () => {
    const input = bar()?.querySelector('input')
    if (!input) throw new Error('no search field')
    return input
  }
  const back = () => container.querySelector<HTMLElement>(`[aria-label="${BACK_TO_LIST_LABEL}"]`)
  const button = (scope: Element, text: string) => {
    const found = [...scope.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent === text || b.textContent?.includes(text))
    if (!found) throw new Error(`no button « ${text} »`)
    return found
  }
  /** The focus on the link « Attaque surprise » of the reading, Ctrl+K, `query`, then Enter on the first result; gives the link. */
  const searchAndChoose = (query: string) => {
    const link = button(column, 'Attaque surprise')
    act(() => link.focus())
    act(() => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true })))
    act(() => {
      const input = field()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, query)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() => void field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
    return link
  }
  return {
    column,
    writes,
    back,
    bar,
    /** Title of the card open in the panel (« État du grimoire » included), or null. */
    title: () => back()?.closest('article, section')?.querySelector('h2')?.textContent ?? null,
    /** Opens a card the way Allan does it, and gives what opened it. */
    open: {
      sheet() {
        const row = button(container.querySelector('aside') ?? container, 'Grimm Forgeval')
        act(() => row.click())
        return row
      },
      session: () => searchAndChoose('séance 1'),
      note: () => searchAndChoose('fui'),
      rule() {
        const link = button(column, 'Attaque surprise')
        act(() => link.click())
        return link
      },
      status() {
        const details = button(container, DETAILS_LABEL)
        act(() => details.click())
        return details
      },
    },
    /** Writes `path` (relative to the vault) and runs one background refresh that sees it. */
    async write(path: string, text: string) {
      await writeFile(join(dir, path), text)
      changes.push({ fileId: path, removed: false, parents: [`${ADV}/Personnages`] })
      await this.refresh()
    },
    /** Removes `path` (relative to the vault) and runs one background refresh that sees it. */
    async remove(path: string) {
      await rm(join(dir, path))
      changes.push({ fileId: path, removed: true })
      await this.refresh()
    },
    /**
     * Runs background refreshes until one sees the vault. Two listeners may answer one event:
     * a refresh started while another task runs answers `busy`, and one started just after the
     * refresh that saw the change answers `unchanged`; a slow machine retries.
     */
    async refresh() {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const before = polls.length
        act(() => void window.dispatchEvent(new Event('online')))
        await settle(Promise.all(polls.slice(before)))
        expect(polls.length).toBeGreaterThan(before)
        const states = (await Promise.all(polls.slice(before))).map((state) => state.status)
        expect(states.filter((status) => status !== 'ok' && status !== 'busy' && status !== 'unchanged')).toEqual([])
        const done = states.filter((status) => status === 'ok').length
        expect(done).toBeLessThanOrEqual(1)
        if (done === 1) return
      }
      throw new Error('no background refresh ran after 5 attempts')
    },
  }
}

type Page = Awaited<ReturnType<typeof mountedPage>>
const OPENED: [string, keyof Page['open'], string][] = [
  ['the sheet', 'sheet', 'Grimm Forgeval'],
  ['the session card', 'session', "Séance 01 · L'arrivée"],
  ['the rule card', 'rule', 'Attaque surprise'],
  ['the note card', 'note', 'Séance 02 · La crypte'],
  ['« État du grimoire »', 'status', VAULT_STATUS_TITLE],
]

describe('SessionPage: the open card across a refresh', () => {
  for (const [label, kind, title] of OPENED) {
    it(`Carte gardée: ${label} stays open; the reading does not move`, async () => {
      const page = await mountedPage()
      page.open[kind]()
      expect(page.title()).toBe(title)

      await page.write(`${ADV}/Personnages/Quarnelle.md`, '---\ntype: personnage\nrole: pnj\n---\n# Quarnelle\n')

      expect(page.title()).toBe(title)
      expect(document.activeElement).toBe(page.back())
      expect(page.column.scrollTop).toBe(400)
      expect(page.writes).toEqual([])
    })
  }

  for (const [label, kind, path] of [
    ['its session', 'session', SESSION_01],
    ['its rule', 'rule', RULE],
    ['its note', 'note', JOURNAL_02],
  ] as const) {
    it(`Carte retirée: a refresh that drops ${label} closes the card as a dropped sheet`, async () => {
      const page = await mountedPage()
      const opener = page.open[kind]()
      expect(page.title()).not.toBeNull()
      expect(document.activeElement).toBe(page.back())

      await page.remove(path)

      expect(page.title()).toBeNull()
      expect(page.back()).toBeNull()
      // The focus was in the card: it goes back to the opener, still in the page here.
      expect(document.activeElement).toBe(opener)
      expect(page.column.scrollTop).toBe(400)
      expect(page.writes).toEqual([])
    })
  }
})

describe('SessionPage: Ctrl+K opens a note of the journal (story 3.7)', () => {
  it('« fui » then Enter: the note card opens in the panel, the reading stays; Escape closes it', async () => {
    const page = await mountedPage()
    /** The steps the outline marks (the scene played, the scene read): opening and closing a card moves none. */
    const marked = () => [...document.querySelectorAll('[aria-current]')].map((step) => `${step.getAttribute('aria-current')}:${step.textContent}`)
    const before = marked()
    expect(before.length).toBeGreaterThan(0)
    page.open.note()

    expect(page.bar()).toBeNull()
    const card = page.back()?.closest('article')
    expect(card?.querySelector('h2')?.textContent).toBe('Séance 02 · La crypte')
    expect(card?.textContent).toContain('21:58 · La salle du gardien')
    expect(card?.textContent).toContain('Le groupe fuit et barricade la porte.')
    expect(document.activeElement).toBe(page.back())
    expect(page.column.scrollTop).toBe(400)
    expect(page.writes).toEqual([])
    expect(marked()).toEqual(before)

    act(() => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))

    expect(page.title()).toBeNull()
    expect(page.column.scrollTop).toBe(400)
    expect(page.writes).toEqual([])
    expect(marked()).toEqual(before)
  })
})
