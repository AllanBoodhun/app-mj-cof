import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { act } from 'react'
import { afterEach, expect, vi } from 'vitest'
import { localVaultReader } from '../../../adapters/local/localVaultReader'
import { createMemoryVaultChanges } from '../../../adapters/memory/memoryVaultChanges'
import type { PollState } from '../../../app/session'
import { VaultError, type VaultErrorKind } from '../../../ports'
import { BACK_TO_LIST_LABEL, DETAILS_LABEL, VAULT_STATUS_TITLE } from '../../labels'
import { COARSE_POINTER_QUERY, ONE_COLUMN_QUERY } from '../../layout'
import { copyVault, dir, mountPage, refreshOnce, settle, syncedApp, vaultOf } from './SessionPage.testkit'

// The page of `SessionPage.dom.test.tsx` and `SessionPage.search.dom.test.tsx`, built on the base of the page tests.

export const ADV = "Aventures/La Crypte d'Essai"
const SESSION_FOLDER = `${ADV}/Séances/02 - La crypte`
const PREP = `${SESSION_FOLDER}/Préparation.md`
const RENAMED = `${SESSION_FOLDER}/Préparation (copie).md`
const SHEET = `${ADV}/Personnages/Grimm Forgeval.md`
/** A second sheet named like `SHEET`: the vault reports homonyms. */
const HOMONYM = `${ADV}/Lieux/Grimm Forgeval.md`
export const PREPARATIONS = [PREP, `${ADV}/Séances/01 - L'arrivée/Préparation.md`]

/** « État du grimoire » in the page, or null. */
const statusView = (container: HTMLElement) =>
  [...container.querySelectorAll('section')].find((section) => section.querySelector('h2')?.textContent === VAULT_STATUS_TITLE) ?? null

const realMatchMedia = window.matchMedia
afterEach(() => {
  window.matchMedia = realMatchMedia
})

/**
 * Replaces `matchMedia` for the one-column query and the pointer query (AD-16: the page tests do not read
 * the CSS); gives the setters that cross the threshold or change the main pointer, as the browser would signal.
 */
function fakeMedia(initial: { oneColumn: boolean; coarse: boolean }) {
  const state: Record<string, boolean> = { [ONE_COLUMN_QUERY]: initial.oneColumn, [COARSE_POINTER_QUERY]: initial.coarse }
  const listeners = new Map<string, Set<() => void>>()
  window.matchMedia = (query: string) => {
    if (!(query in state)) return realMatchMedia.call(window, query)
    const list = {
      media: query,
      get matches() {
        return state[query]
      },
      addEventListener: (_type: string, listener: () => void) => (listeners.get(query) ?? listeners.set(query, new Set()).get(query))?.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.get(query)?.delete(listener),
    }
    return list as unknown as MediaQueryList
  }
  const setter = (query: string) => (value: boolean) => {
    state[query] = value
    act(() => listeners.get(query)?.forEach((listener) => listener()))
  }
  return { setOneColumn: setter(ONE_COLUMN_QUERY), setCoarse: setter(COARSE_POINTER_QUERY) }
}

export interface MountOptions {
  /** Edits the copy of the vault before the page opens. */
  prepare?: (dir: string) => Promise<void>
  /** False opens the page signed out, on what the device already holds. */
  signedIn?: boolean
  /** Set: the window is under (true) or over (false) the one-column width, and can cross it. */
  oneColumn?: boolean
  /** Set: the main pointer is a finger (true) or fine (false), and can change. */
  coarse?: boolean
}

/** Mounts `SessionPage` on a copy of the example vault, already synced on this device. */
export async function mount({ prepare, signedIn: startSignedIn = true, oneColumn, coarse }: MountOptions = {}) {
  await copyVault(prepare)
  const media = oneColumn === undefined && coarse === undefined ? null : fakeMedia({ oneColumn: oneColumn ?? false, coarse: coarse ?? false })
  const missing = (option: string) => () => {
    throw new Error(`mount with \`${option}\` to change it`)
  }
  const setOneColumn = media && oneColumn !== undefined ? media.setOneColumn : missing('oneColumn')
  const setCoarse = media && coarse !== undefined ? media.setCoarse : missing('coarse')
  const changes = createMemoryVaultChanges()
  let online = true
  let signedIn = startSignedIn
  /** Kind of error the vault throws while set, as Google would. */
  let failing: VaultErrorKind | null = null
  let signInFailing = false
  const reader = localVaultReader(dir)
  const { app } = await syncedApp(
    {
      auth: {
        getToken: async () => 'token',
        signIn: async () => {
          if (signInFailing) throw new VaultError('forbidden', 'Fenêtre bloquée')
          signedIn = true
        },
        isSignedIn: () => signedIn,
        invalidate: () => {},
      },
      vault: {
        ...vaultOf(changes, reader),
        listChildren: (folderId) => (failing ? Promise.reject(new VaultError(failing, 'Détail brut de Google')) : reader.listChildren(folderId)),
      },
      isOnline: () => online,
    },
    changes,
  )
  const { container, polls, syncs } = await mountPage(app)

  const column = container.querySelector('main')
  if (!column) throw new Error('no reading column')
  const header = column.previousElementSibling
  if (!(header instanceof HTMLElement)) throw new Error('no reading header')
  return {
    changes,
    container,
    column,
    header,
    polls,
    syncs,
    setOnline: (value: boolean) => (online = value),
    failWith: (kind: VaultErrorKind | null) => (failing = kind),
    failSignIn: (value: boolean) => (signInFailing = value),
    setOneColumn,
    setCoarse,
  }
}

/**
 * `SessionPage` on a copy of the example vault, synced on session 02, with its
 * reading column at `scrollTop = 400` and a spy on everything that scrolls it.
 */
export async function mountedPage(options: MountOptions = {}) {
  const { changes, container, column, header, polls, syncs, setOnline, failWith, failSignIn, setOneColumn, setCoarse } = await mount(options)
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
    refresh: (): Promise<PollState> => refreshOnce({ syncs, polls }),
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
    header,
    /** The three children of the reading header: banner, reminder, status line. */
    headerNodes: () => [...header.children],
    /** Text of the status line, the last child of the header. */
    statusLine: () => header.children[2]?.querySelector('p')?.textContent ?? '',
    /** Labels of the buttons of the status line. */
    statusButtons: () => [...(header.children[2]?.querySelectorAll('button') ?? [])].map((button) => button.textContent),
    details: () => {
      const button = [...header.querySelectorAll('button')].find((b) => b.textContent === DETAILS_LABEL)
      if (!button) throw new Error('no « Détails »')
      return button
    },
    /** « État du grimoire », open in the panel (it is nowhere else while a preparation is shown), or null. */
    statusView: () => statusView(container),
    /** Cuts or restores the network, as the browser says it; the return of the network runs one refresh. */
    async setNetwork(value: boolean) {
      setOnline(value)
      const before = polls.length
      act(() => void window.dispatchEvent(new Event(value ? 'online' : 'offline')))
      await settle(Promise.all(polls.slice(before)))
    },
    /** Submits the folder form of « État du grimoire »: a sync Allan asks for, failing with `kind` if set. */
    async syncFromView(kind: VaultErrorKind | null) {
      failWith(kind)
      const form = statusView(container)?.querySelector('form')
      if (!(form instanceof HTMLFormElement)) throw new Error('no folder form in the view')
      const before = syncs.length
      act(() => void form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
      await settle(Promise.all(syncs.slice(before)))
      failWith(null)
    },
    /** Clicks a button of the status line by its label; a sync it starts is not awaited (see `settle`). */
    clickLine(label: string) {
      const button = [...(header.children[2]?.querySelectorAll('button') ?? [])].find((b) => b.textContent === label)
      if (!button) throw new Error(`no « ${label} » in the status line`)
      act(() => button.click())
    },
    failSignIn,
    /** Crosses the one-column width (mounted with `oneColumn`). */
    setOneColumn,
    /** Changes the main pointer (mounted with `coarse`). */
    setCoarse,
    settleSyncs: () => settle(Promise.all(syncs)),
    /** Drops the link to « Rat géant » from the preparation: its card leaves the session. */
    async dropRatLink() {
      await this.editPreparation((text) => text.replace('[[Rat géant\\|rats géants]]', 'rats géants'))
    },
    /**
     * Adds an adventure « A Autre », opened before « La Crypte d'Essai » (alphabetical order),
     * whose only session is also 02 and which has its own sheet of Grimm Forgeval.
     */
    async addOtherAdventure() {
      const other = 'Aventures/A Autre'
      await mkdir(at(`${other}/Séances/02 - Ailleurs`), { recursive: true })
      await mkdir(at(`${other}/Personnages`), { recursive: true })
      await writeFile(at(`${other}/Aventure.md`), '# A Autre\n')
      await writeFile(at(`${other}/Personnages/Grimm Forgeval.md`), '---\ntype: personnage\nrole: pnj\n---\n# Grimm Forgeval\n')
      await writeFile(at(`${other}/Séances/02 - Ailleurs/Préparation.md`), '# Ailleurs\n\n## Une autre scène\n\nTexte ailleurs.\n')
      changes.push({ fileId: other, removed: false, parents: [SESSION_FOLDER] })
    },
    async addHomonym() {
      await writeFile(at(HOMONYM), '---\ntype: lieu\n---\n# Grimm Forgeval\n')
      changes.push({ fileId: HOMONYM, removed: false, parents: [`${ADV}/Lieux`] })
    },
    async removeHomonym() {
      await rm(at(HOMONYM))
      changes.push({ fileId: HOMONYM, removed: true })
    },
    /** Adds a sheet of character at `path` (relative to the adventure), as Drive reports it. */
    async addSheet(path: string, text: string) {
      await writeFile(at(`${ADV}/${path}`), text)
      changes.push({ fileId: `${ADV}/${path}`, removed: false, parents: [`${ADV}/Personnages`] })
    },
    async removeSheet(path: string) {
      await rm(at(`${ADV}/${path}`))
      changes.push({ fileId: `${ADV}/${path}`, removed: true })
    },
  }
}
