// @vitest-environment happy-dom
import { cp, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { act, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { LOCAL_ROOT_ID, localVaultReader } from '../../../adapters/local/localVaultReader'
import { createMemoryFileCache } from '../../../adapters/memory/memoryFileCache'
import { createMemoryLocalState } from '../../../adapters/memory/memoryLocalState'
import { createMemoryTabLock } from '../../../adapters/memory/memoryTabLock'
import { createMemoryVaultChanges } from '../../../adapters/memory/memoryVaultChanges'
import { createSessionApp, type PollState } from '../../../app/session'
import { BACK_TO_LIST_LABEL } from '../../labels'
import { SessionPage } from './SessionPage'

// happy-dom computes no layout (every rect is 0): these tests prove that nothing writes the
// scroll position of the reading column, not where a pixel lands (Allan checks that on Pages).

// `import.meta.dirname`: the global `URL` is happy-dom's here, which `fileURLToPath` refuses.
const FIXTURE = join(import.meta.dirname, '../../../../fixtures/vault-exemple')
const ADV = "Aventures/La Crypte d'Essai"
const SESSION_FOLDER = `${ADV}/Séances/02 - La crypte`
const PREP = `${SESSION_FOLDER}/Préparation.md`
const RENAMED = `${SESSION_FOLDER}/Préparation (copie).md`
const SHEET = `${ADV}/Personnages/Grimm Forgeval.md`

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

/** Lets the pending promises, timers and React updates run to their end. */
async function settle(task?: Promise<unknown>) {
  await act(async () => {
    await task
    for (let round = 0; round < 10; round += 1) await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/**
 * `SessionPage` on a copy of the example vault, synced on session 02, with its
 * reading column at `scrollTop = 400` and a spy on everything that scrolls it.
 */
async function mountedPage() {
  dir = await mkdtemp(join(tmpdir(), 'vault-'))
  await cp(FIXTURE, dir, { recursive: true })
  const changes = createMemoryVaultChanges()
  const app = createSessionApp({
    auth: { getToken: async () => 'token', signIn: async () => {}, isSignedIn: () => true, invalidate: () => {} },
    vault: { ...localVaultReader(dir), startPageToken: changes.startPageToken, listChanges: changes.listChanges },
    cache: createMemoryFileCache(),
    state: createMemoryLocalState(),
    lock: createMemoryTabLock(),
  })
  // The device already holds the vault and its root folder: the page shows the cache, then syncs.
  await app.sync(LOCAL_ROOT_ID)
  const syncs: Promise<unknown>[] = []
  const sync = app.sync
  app.sync = (ref) => {
    const running = sync(ref)
    syncs.push(running)
    return running
  }
  const polls: Promise<PollState>[] = []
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
  const scrollTo = vi.fn()
  column.scrollTo = scrollTo
  const rect = column.getBoundingClientRect.bind(column)
  const measured = vi.spyOn(column, 'getBoundingClientRect')
  /** Text of the column each time it was measured. */
  const measuredTexts: string[] = []
  measured.mockImplementation(() => {
    measuredTexts.push(column.textContent ?? '')
    return rect()
  })

  const at = (path: string) => join(dir, path)
  return {
    container,
    column,
    /** Every write to the scroll position of the reading column. */
    scrolled: () => ({ writes, scrollTo: scrollTo.mock.calls }),
    measured,
    /** True when the column was measured before the added line reached the DOM (the anchor, before render). */
    measuredOnOldText: () => measuredTexts.some((text) => !text.includes('Une ligne ajoutée.')),
    /** Runs one background refresh, as when the network comes back, and waits for its end. */
    async refresh(): Promise<PollState> {
      const before = polls.length
      act(() => void window.dispatchEvent(new Event('online')))
      expect(polls.length).toBe(before + 1)
      const result = await polls[before]
      await settle()
      return result
    },
    async editSheet() {
      await writeFile(at(SHEET), '---\ntype: personnage\nrole: pnj\nresume: Forgeron bourru.\n---\n# Grimm Forgeval\n')
      changes.push({ fileId: SHEET, removed: false, parents: [`${ADV}/Personnages`] })
    },
    async editPreparation(edit: (text: string) => string) {
      await writeFile(at(PREP), edit(await readFile(at(PREP), 'utf8')))
      changes.push({ fileId: PREP, removed: false, parents: [SESSION_FOLDER] })
    },
    async hidePreparation() {
      await rename(at(PREP), at(RENAMED))
      changes.push({ fileId: PREP, removed: true }, { fileId: RENAMED, removed: false, parents: [SESSION_FOLDER] })
    },
    async restorePreparation() {
      await rename(at(RENAMED), at(PREP))
      changes.push({ fileId: RENAMED, removed: true }, { fileId: PREP, removed: false, parents: [SESSION_FOLDER] })
    },
    /** Opens the card of an entity from the session panel. */
    openCard(name: string) {
      const row = [...container.querySelectorAll('aside button')].find((button) => button.textContent?.includes(name))
      if (!(row instanceof HTMLElement)) throw new Error(`no row for ${name}`)
      act(() => row.click())
    },
    cardBack: () => container.querySelector<HTMLElement>(`[aria-label="${BACK_TO_LIST_LABEL}"]`),
  }
}

describe('SessionPage: the reading column moves only on a gesture of Allan (story 12)', () => {
  it('Texte inchangé: a refresh that only edits a sheet neither scrolls nor re-anchors the reading', async () => {
    const page = await mountedPage()
    await page.editSheet()

    expect(await page.refresh()).toMatchObject({ status: 'ok' })

    expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })
    // The content shown is kept: the anchor is not even measured.
    expect(page.measured).not.toHaveBeenCalled()
  })

  it('Texte changé au-dessus: the anchor is measured on the old content, and a gap under 1 px writes nothing', async () => {
    const page = await mountedPage()
    await page.editPreparation((text) => text.replace('## La porte scellée', 'Une ligne ajoutée.\n\n## La porte scellée'))

    expect(await page.refresh()).toMatchObject({ status: 'ok' })

    expect(page.column.textContent).toContain('Une ligne ajoutée.')
    // The anchor was measured while the DOM still held the old text, then happy-dom's gap is 0: no write.
    expect(page.measuredOnOldText()).toBe(true)
    expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })
  })

  it('Absente puis retour: the reading stays still and the open card stays open', async () => {
    const page = await mountedPage()
    page.openCard('Grimm Forgeval')
    expect(page.cardBack()).not.toBeNull()

    await page.hidePreparation()
    expect(await page.refresh()).toEqual({ status: 'unchanged' })
    expect(page.cardBack()).not.toBeNull()
    expect(page.column.textContent).toContain('Le cimetière sous la lune')

    await page.restorePreparation()
    expect(await page.refresh()).toMatchObject({ status: 'ok' })

    expect(page.cardBack()).not.toBeNull()
    expect(page.column.textContent).toContain('Le cimetière sous la lune')
    expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })
  })

  it('Fiche ouverte puis fermée: the reading does not move', async () => {
    const page = await mountedPage()
    page.openCard('Grimm Forgeval')
    const back = page.cardBack()
    expect(back).not.toBeNull()
    act(() => back?.click())
    expect(page.cardBack()).toBeNull()

    expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })
  })

  it('Témoin: a click in the outline is seen by the spy', async () => {
    const page = await mountedPage()
    const step = [...page.container.querySelectorAll('nav button')].find((button) => button.textContent?.includes('La porte scellée'))
    if (!(step instanceof HTMLElement)) throw new Error('no outline step')

    act(() => step.click())

    expect(page.scrolled().scrollTo).toHaveLength(1)
  })
})
