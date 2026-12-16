// @vitest-environment happy-dom
import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { act, StrictMode, useMemo } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { LOCAL_ROOT_ID, localVaultReader } from '../../../adapters/local/localVaultReader'
import { createMemoryFileCache } from '../../../adapters/memory/memoryFileCache'
import { createMemoryLocalState } from '../../../adapters/memory/memoryLocalState'
import { createMemoryNoteOutbox } from '../../../adapters/memory/memoryNoteOutbox'
import { createMemoryTabLock } from '../../../adapters/memory/memoryTabLock'
import { createMemoryVaultChanges } from '../../../adapters/memory/memoryVaultChanges'
import { createSessionApp, type PollState } from '../../../app/session'
import { VaultError, type VaultErrorKind } from '../../../ports'
import {
  BACK_TO_LIST_LABEL,
  DETAILS_LABEL,
  HOUSE_RULE_LABEL,
  LINKED_NPCS_LABEL,
  NO_DIAGNOSTICS,
  NO_PREPARATION,
  NO_SEARCH_RESULT,
  PLACE_SESSIONS_LABEL,
  READ_ERRORS,
  SEARCH_LABEL,
  VAULT_STATUS_TITLE,
} from '../../labels'
import { SessionPage } from './SessionPage'
import { useEntitySheet } from './useEntitySheet'

// happy-dom computes no layout (every rect is 0): these tests prove that nothing writes the
// scroll position of the reading column, not where a pixel lands (Allan checks that on Pages).

// `import.meta.dirname`: the global `URL` is happy-dom's here, which `fileURLToPath` refuses.
const FIXTURE = join(import.meta.dirname, '../../../../fixtures/vault-exemple')
const ADV = "Aventures/La Crypte d'Essai"
const SESSION_FOLDER = `${ADV}/Séances/02 - La crypte`
const PREP = `${SESSION_FOLDER}/Préparation.md`
const RENAMED = `${SESSION_FOLDER}/Préparation (copie).md`
const SHEET = `${ADV}/Personnages/Grimm Forgeval.md`
/** A second sheet named like `SHEET`: the vault reports homonyms. */
const HOMONYM = `${ADV}/Lieux/Grimm Forgeval.md`
const PREPARATIONS = [PREP, `${ADV}/Séances/01 - L'arrivée/Préparation.md`]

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

/** « État du grimoire » in the page, or null. */
const statusView = (container: HTMLElement) =>
  [...container.querySelectorAll('section')].find((section) => section.querySelector('h2')?.textContent === VAULT_STATUS_TITLE) ?? null

interface MountOptions {
  /** Edits the copy of the vault before the page opens. */
  prepare?: (dir: string) => Promise<void>
  /** False opens the page signed out, on what the device already holds. */
  signedIn?: boolean
}

/** Mounts `SessionPage` on a copy of the example vault, already synced on this device. */
async function mount({ prepare, signedIn: startSignedIn = true }: MountOptions = {}) {
  dir = await mkdtemp(join(tmpdir(), 'vault-'))
  await cp(FIXTURE, dir, { recursive: true })
  await prepare?.(dir)
  const changes = createMemoryVaultChanges()
  let online = true
  let signedIn = startSignedIn
  /** Kind of error the vault throws while set, as Google would. */
  let failing: VaultErrorKind | null = null
  let signInFailing = false
  const reader = localVaultReader(dir)
  const app = createSessionApp({
    outbox: createMemoryNoteOutbox(),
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
      ...reader,
      listChildren: (folderId) => (failing ? Promise.reject(new VaultError(failing, 'Détail brut de Google')) : reader.listChildren(folderId)),
      startPageToken: changes.startPageToken,
      listChanges: changes.listChanges,
    },
    cache: createMemoryFileCache(),
    state: createMemoryLocalState(),
    lock: createMemoryTabLock(),
    isOnline: () => online,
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
  }
}

/**
 * `SessionPage` on a copy of the example vault, synced on session 02, with its
 * reading column at `scrollTop = 400` and a spy on everything that scrolls it.
 */
async function mountedPage(options: MountOptions = {}) {
  const { changes, container, column, header, polls, syncs, setOnline, failWith, failSignIn } = await mount(options)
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

describe('SessionPage: the reading header keeps its height (story 14)', () => {
  type Page = Awaited<ReturnType<typeof mountedPage>>
  /** The header still holds the very same three nodes: only their texts and buttons changed. */
  const sameHeader = (page: Page, nodes: Element[]) => {
    expect(page.headerNodes()).toHaveLength(3)
    page.headerNodes().forEach((node, index) => expect(node).toBe(nodes[index]))
  }
  const still = (page: Page) => expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })

  it('Hors ligne puis en ligne: the line says so, then shows its state again', async () => {
    const page = await mountedPage()
    const nodes = page.headerNodes()
    expect(page.statusLine()).toBe('Grimoire à jour')
    expect(page.statusButtons()).toEqual([DETAILS_LABEL])

    await page.setNetwork(false)
    expect(page.statusLine()).toBe('Hors ligne : tu lis la version gardée sur cet appareil.')
    sameHeader(page, nodes)

    await page.setNetwork(true)
    expect(page.statusLine()).toBe('Grimoire à jour')
    sameHeader(page, nodes)
    still(page)
  })

  it('Erreur de lecture: short text and « Se reconnecter » in the line, full message and detail in the view', async () => {
    const page = await mountedPage()
    const nodes = page.headerNodes()
    act(() => page.details().click())

    await page.syncFromView('forbidden')

    expect(page.statusLine()).toBe('Google refuse l’accès au dossier.')
    expect(page.statusButtons()).toEqual(['Se reconnecter', DETAILS_LABEL])
    const view = page.statusView()
    expect(view?.textContent).toContain(READ_ERRORS.forbidden)
    expect(view?.textContent).toContain('Détail brut de Google')
    sameHeader(page, nodes)
    still(page)
  })

  it('Session expirée pendant la synchro: « Se reconnecter » in the line, the folder form leaves the view', async () => {
    const page = await mountedPage()
    const nodes = page.headerNodes()
    act(() => page.details().click())

    await page.syncFromView('auth-expired')

    expect(page.statusLine()).toBe('Ta session Google a expiré.')
    expect(page.statusButtons()).toEqual(['Se reconnecter', DETAILS_LABEL])
    expect(page.statusView()?.querySelector('form')).toBeNull()
    sameHeader(page, nodes)
    still(page)
  })

  it('Diagnostic ajouté puis corrigé: the line and the open view follow each refresh', async () => {
    const page = await mountedPage()
    const nodes = page.headerNodes()
    act(() => page.details().click())
    expect(page.statusView()?.textContent).toContain(NO_DIAGNOSTICS)

    await page.addHomonym()
    expect(await page.refresh()).toMatchObject({ status: 'ok' })
    expect(page.statusLine()).toBe('1 point à vérifier')
    expect(page.statusView()?.textContent).toContain('Fiches homonymes')
    sameHeader(page, nodes)

    await page.removeHomonym()
    expect(await page.refresh()).toMatchObject({ status: 'ok' })
    expect(page.statusLine()).toBe('Grimoire à jour')
    expect(page.statusView()?.textContent).toContain(NO_DIAGNOSTICS)
    sameHeader(page, nodes)
    still(page)
  })

  it('Vue ouverte: a refresh that changes the cards keeps it open', async () => {
    const page = await mountedPage()
    act(() => page.details().click())
    await page.editSheet()

    expect(await page.refresh()).toMatchObject({ status: 'ok' })

    expect(page.statusView()).not.toBeNull()
    still(page)
  })

  it('Signed out, sign-in error, then « Actualisation… »: the same three nodes all along', async () => {
    const page = await mountedPage({ signedIn: false })
    const nodes = page.headerNodes()
    expect(page.statusLine()).toBe('Tu lis la version gardée sur cet appareil.')
    expect(page.statusButtons()).toEqual(['Se connecter', DETAILS_LABEL])

    page.failSignIn(true)
    page.clickLine('Se connecter')
    await page.settleSyncs()
    expect(page.statusLine()).toBe('La connexion Google n’a pas abouti.')
    expect(page.statusButtons()).toEqual(['Se reconnecter', DETAILS_LABEL])
    sameHeader(page, nodes)

    page.failSignIn(false)
    page.clickLine('Se reconnecter')
    // The sign-in answers, then the sync starts: « Actualisation… » until it ends.
    await act(async () => {
      for (let round = 0; round < 3; round += 1) await Promise.resolve()
    })
    expect(page.statusLine()).toBe('Actualisation…')
    sameHeader(page, nodes)
    await page.settleSyncs()
    expect(page.statusLine()).toBe('Grimoire à jour')
    sameHeader(page, nodes)
    still(page)
  })

  it('Vue ouverte, puis Échap: back to the list, focus on « Détails »; Escape in the folder field stays there', async () => {
    const page = await mountedPage()
    const details = page.details()
    act(() => details.click())
    expect(page.statusView()).not.toBeNull()
    expect(document.activeElement).toBe(page.cardBack())

    const field = page.statusView()?.querySelector('input')
    if (!(field instanceof HTMLInputElement)) throw new Error('no folder field')
    field.focus()
    act(() => void field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(page.statusView()).not.toBeNull()
    expect(document.activeElement).toBe(field)

    page.cardBack()?.focus()
    act(() => void document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(page.statusView()).toBeNull()
    expect(document.activeElement).toBe(details)
    still(page)
  })

  it('Fiche ouverte depuis la lecture par-dessus la vue: closing it gives the focus back to the link', async () => {
    const page = await mountedPage()
    act(() => page.details().click())
    expect(page.statusView()).not.toBeNull()
    const link = [...page.column.querySelectorAll('button')].find((button) => button.textContent?.includes('Crypte oubliée'))
    if (!(link instanceof HTMLElement)) throw new Error('no link to the Crypte oubliée in the reading')
    act(() => link.click())
    expect(page.statusView()).toBeNull()

    act(() => page.cardBack()?.click())
    expect(document.activeElement).toBe(link)
    still(page)
  })

  it('Aucune préparation: form, errors and diagnostics in the reading column, the header empty', async () => {
    const { column, header } = await mount({
      prepare: async (vault) => {
        for (const path of PREPARATIONS) await rm(join(vault, path))
      },
    })

    expect(header.children).toHaveLength(0)
    expect(column.textContent).toContain(VAULT_STATUS_TITLE)
    expect(column.textContent).toContain(NO_PREPARATION)
    expect(column.querySelector('form')).not.toBeNull()
    expect(column.querySelector(`[aria-label="${BACK_TO_LIST_LABEL}"]`)).toBeNull()
  })
})

/** `useEntitySheet` alone: a card « a » kept open in an `<article>` until it closes, an opener, a field elsewhere. */
function SheetHarness({ cards }: { cards: ReadonlyMap<string, unknown> }) {
  const cardOf = useMemo(() => (key: string) => cards.get(key), [cards])
  const sheet = useEntitySheet(cardOf)
  return (
    <>
      <div ref={sheet.listRef}>
        <button type="button" onClick={(event) => sheet.open('a', event.currentTarget)}>
          Ouvrir
        </button>
      </div>
      <input aria-label="Ailleurs" />
      {/* As `PanelColumn`: the card is rendered from `cards`, so it leaves the DOM before the hook closes it. */}
      {sheet.sheet && cards.has(sheet.sheet.key) && (
        <article>
          <button type="button" ref={sheet.backRef} onClick={sheet.close}>
            ←
          </button>
        </article>
      )}
    </>
  )
}

function mountSheet() {
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const setCards = (cards: ReadonlyMap<string, unknown>) => act(() => root?.render(<SheetHarness cards={cards} />))
  setCards(new Map([['a', {}]]))
  const opener = container.querySelector<HTMLElement>('div > button')
  const field = container.querySelector<HTMLElement>('input')
  if (!opener || !field) throw new Error('no harness')
  return { opener, field, back: () => container.querySelector<HTMLElement>('article button'), setCards }
}

describe('SessionPage: the joins between stories (story 13)', () => {
  /** The session picker: its button and its list. */
  const pickerOf = (container: HTMLElement) => {
    const button = container.querySelector<HTMLElement>('[aria-haspopup="listbox"]')
    const list = container.querySelector<HTMLElement>('[role="listbox"]')
    if (!button || !list) throw new Error('no session picker')
    return { button, list }
  }
  const panelRow = (container: HTMLElement, name: string) =>
    [...container.querySelectorAll<HTMLElement>('aside button')].find((button) => button.textContent?.includes(name))

  it('Fermeture automatique, focus ailleurs: the card closes, the focus and the open picker stay', async () => {
    const page = await mountedPage()
    page.openCard('Rat géant')
    expect(page.cardBack()).not.toBeNull()
    const picker = pickerOf(page.container)
    act(() => picker.button.click())
    expect(document.activeElement).toBe(picker.list)

    await page.dropRatLink()
    expect(await page.refresh()).toMatchObject({ status: 'ok' })

    expect(page.cardBack()).toBeNull()
    expect(document.activeElement).toBe(picker.list)
    expect(picker.button.getAttribute('aria-expanded')).toBe('true')
    expect(picker.list.hidden).toBe(false)
  })

  it('Fermeture automatique, focus dans la fiche, ouvreur détaché: the focus is left alone', async () => {
    const page = await mountedPage()
    const row = panelRow(page.container, 'Rat géant')
    page.openCard('Rat géant')
    expect(document.activeElement).toBe(page.cardBack())

    await page.dropRatLink()
    expect(await page.refresh()).toMatchObject({ status: 'ok' })

    expect(page.cardBack()).toBeNull()
    // « Rat géant » left the session: its row, the opener, left the list with its card.
    expect(row?.isConnected).toBe(false)
    expect(document.activeElement).toBe(document.body)
  })

  it('Fermeture automatique, focus dans la fiche: the focus goes back to the opener', () => {
    const { opener, back, setCards } = mountSheet()
    act(() => opener.click())
    expect(document.activeElement).toBe(back())

    setCards(new Map())
    expect(back()).toBeNull()
    expect(document.activeElement).toBe(opener)
  })

  it('Fermeture automatique, focus perdu: the focus goes back to the opener', () => {
    const { opener, back, setCards } = mountSheet()
    act(() => opener.click())
    act(() => back()?.blur())
    expect(document.activeElement).toBe(document.body)

    setCards(new Map())
    expect(document.activeElement).toBe(opener)
  })

  it('Fermeture automatique, focus ailleurs: the focus stays where it is', () => {
    const { opener, field, back, setCards } = mountSheet()
    act(() => opener.click())
    act(() => field.focus())

    setCards(new Map())
    expect(back()).toBeNull()
    expect(document.activeElement).toBe(field)
  })

  it('Même numéro, autre aventure: the open card closes and the reading starts at its top', async () => {
    const page = await mountedPage()
    page.openCard('Grimm Forgeval')
    expect(page.cardBack()).not.toBeNull()

    await page.addOtherAdventure()
    expect(await page.refresh()).toMatchObject({ status: 'ok' })

    expect(page.column.textContent).toContain('Texte ailleurs.')
    expect(page.cardBack()).toBeNull()
    expect(page.scrolled().writes).toEqual([0])
  })
})

describe('SessionPage: Ctrl+K finds a name and opens its card in the panel (story 2.4)', () => {
  type Page = Awaited<ReturnType<typeof mountedPage>>

  /** Ctrl+K (or Cmd+K) typed on `target`, the focused element by default; returns the event. */
  const ctrlK = (target: Element | null = document.activeElement, init: KeyboardEventInit = { ctrlKey: true }) => {
    const event = new KeyboardEvent('keydown', { key: 'k', bubbles: true, cancelable: true, ...init })
    act(() => void (target ?? document.body).dispatchEvent(event))
    return event
  }
  const bar = () => document.querySelector<HTMLElement>(`[role="dialog"][aria-label="${SEARCH_LABEL}"]`)
  const field = () => {
    const input = bar()?.querySelector('input')
    if (!input) throw new Error('no search field')
    return input
  }
  const type = (value: string) =>
    act(() => {
      const input = field()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  const press = (key: string, target: Element | null = document.activeElement) =>
    act(() => void target?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })))
  const results = () => [...(bar()?.querySelectorAll('[role="option"]') ?? [])].map((option) => option.textContent)
  const cardName = (page: Page) => page.cardBack()?.closest('article')?.querySelector('h2')?.textContent ?? null
  const readingLink = (page: Page, text: string) => {
    const link = [...page.column.querySelectorAll<HTMLElement>('button')].find((button) => button.textContent?.includes(text))
    if (!link) throw new Error(`no link to ${text} in the reading`)
    return link
  }
  /** Records every write to the scroll position of the panel list and of the panel column. */
  const watchPanel = (page: Page) => {
    const list = page.container.querySelector('aside')?.parentElement
    const column = list?.parentElement
    if (!list || !column) throw new Error('no panel')
    const writes: number[] = []
    for (const element of [list, column]) {
      let top = 120
      Object.defineProperty(element, 'scrollTop', {
        configurable: true,
        get: () => top,
        set: (value: number) => {
          writes.push(value)
          top = value
        },
      })
    }
    return writes
  }

  it('Ctrl+K depuis la lecture, « hélo », Entrée: the card opens in the panel, nothing scrolls, « ← » has the focus', async () => {
    const page = await mountedPage()
    const panelWrites = watchPanel(page)
    const link = readingLink(page, 'Crypte oubliée')
    link.focus()
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')

    expect(ctrlK().defaultPrevented).toBe(true)
    expect(bar()).not.toBeNull()
    expect(document.activeElement).toBe(field())
    type('hélo')
    expect(results()).toEqual(['HHéloïse BrumeFichePrêtresse humaine, calme et têtue.'])
    press('Enter')

    expect(bar()).toBeNull()
    expect(cardName(page)).toBe('Héloïse Brume')
    expect(document.activeElement).toBe(page.cardBack())
    expect(page.column.scrollTop).toBe(400)
    expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })
    expect(panelWrites).toEqual([])
    expect(focus.mock.calls.length).toBeGreaterThan(0)
    for (const [options] of focus.mock.calls) expect(options).toEqual({ preventScroll: true })
    focus.mockRestore()

    // Closing the card gives the focus back to the element focused before Ctrl+K.
    act(() => page.cardBack()?.click())
    expect(document.activeElement).toBe(link)
    expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })
  })

  it('Cmd+K opens it too; Ctrl+K again while open keeps the same bar and the same text', async () => {
    const page = await mountedPage()
    expect(ctrlK(document.body, { metaKey: true }).defaultPrevented).toBe(true)
    expect(bar()).not.toBeNull()
    type('gri')
    expect(ctrlK().defaultPrevented).toBe(true)
    expect(field().value).toBe('gri')
    expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })
  })

  it('Ctrl+K depuis une saisie: the browser does nothing else; Escape gives the focus back to the field', async () => {
    const page = await mountedPage()
    act(() => page.details().click())
    const input = page.statusView()?.querySelector('input')
    if (!(input instanceof HTMLInputElement)) throw new Error('no folder field')
    input.focus()

    expect(ctrlK().defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(field())

    press('Escape')
    expect(bar()).toBeNull()
    expect(page.statusView()).not.toBeNull()
    expect(document.activeElement).toBe(input)
    expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })
  })

  it('Échap puis Échap: the first closes the search only, the second the card', async () => {
    const page = await mountedPage()
    page.openCard('Grimm Forgeval')
    const back = page.cardBack()
    expect(document.activeElement).toBe(back)

    ctrlK()
    type('lysan')
    press('Escape')
    expect(bar()).toBeNull()
    expect(cardName(page)).toBe('Grimm Forgeval')
    expect(document.activeElement).toBe(back)

    press('Escape')
    expect(page.cardBack()).toBeNull()
    expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })
  })

  it('Fiche déjà ouverte: another name takes its place and keeps the first opener', async () => {
    const page = await mountedPage()
    const row = [...page.container.querySelectorAll<HTMLElement>('aside button')].find((button) => button.textContent?.includes('Grimm Forgeval'))
    page.openCard('Grimm Forgeval')

    ctrlK()
    type('LYSAN')
    press('Enter')
    expect(cardName(page)).toBe('Lysandre')
    expect(document.activeElement).toBe(page.cardBack())

    act(() => page.cardBack()?.click())
    expect(page.cardBack()).toBeNull()
    expect(document.activeElement).toBe(row)
  })

  it('a click on a result opens it; a click outside the bar closes it', async () => {
    const page = await mountedPage()
    ctrlK(document.body)
    type('combe')
    const option = bar()?.querySelector<HTMLElement>('[role="option"]')
    act(() => option?.click())
    expect(bar()).toBeNull()
    expect(cardName(page)).toBe('Combe-Grise')

    ctrlK()
    act(() => void page.column.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    expect(bar()).toBeNull()
    expect(cardName(page)).toBe('Combe-Grise')
  })

  it('Aucun nom: the message of the game, the text typed stays', async () => {
    await mountedPage()
    ctrlK(document.body)
    type('xyzzy')
    expect(bar()?.textContent).toContain(NO_SEARCH_RESULT)
    expect(field().value).toBe('xyzzy')
    expect(results()).toEqual([])
    type('  ')
    expect(bar()?.textContent).not.toContain(NO_SEARCH_RESULT)
  })

  it('Rafraîchissement: a sheet added is found, a sheet removed no longer', async () => {
    const page = await mountedPage()
    const path = 'Personnages/Zéphine Cordelâche.md'
    ctrlK(document.body)
    type('zeph')
    expect(results()).toEqual([])

    await page.addSheet(path, '---\ntype: personnage\nrole: pnj\n---\n# Zéphine Cordelâche\n')
    expect(await page.refresh()).toMatchObject({ status: 'ok' })
    type('ZÉPH')
    expect(results()).toEqual(['ZZéphine CordelâcheFiche'])

    await page.removeSheet(path)
    expect(await page.refresh()).toMatchObject({ status: 'ok' })
    type('zeph')
    expect(results()).toEqual([])
  })

  it('Pas de préparation: Ctrl+K does nothing', async () => {
    await mount({
      prepare: async (vault) => {
        for (const path of PREPARATIONS) await rm(join(vault, path))
      },
    })
    expect(ctrlK(document.body).defaultPrevented).toBe(false)
    expect(bar()).toBeNull()
  })
})

describe('SessionPage: each result shows its origin and excerpt (story 2.5)', () => {
  const bar = () => document.querySelector<HTMLElement>(`[role="dialog"][aria-label="${SEARCH_LABEL}"]`)
  const field = () => {
    const input = bar()?.querySelector('input')
    if (!input) throw new Error('no search field')
    return input
  }
  const ctrlK = () => act(() => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true })))
  const type = (value: string) =>
    act(() => {
      const input = field()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  const press = (key: string) => act(() => void field().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })))
  const optionNames = () => [...(bar()?.querySelectorAll('[role="option"]') ?? [])].map((option) => option.querySelector('span span')?.textContent)
  const activeName = () => document.getElementById(field().getAttribute('aria-activedescendant') ?? '')?.querySelector('span span')?.textContent
  const groupTitles = () =>
    [...(bar()?.querySelectorAll('[role="group"]') ?? [])].map((group) => document.getElementById(group.getAttribute('aria-labelledby') ?? '')?.textContent)

  /** The page on session 01 of the example vault, its reading column at `scrollTop = 400` with a spy. */
  async function onSession01(options: MountOptions = {}) {
    const page = await mount(options)
    const picker = page.container.querySelector<HTMLElement>('[aria-haspopup="listbox"]')
    act(() => picker?.click())
    const option = [...page.container.querySelectorAll<HTMLElement>('[role="option"]')].find((li) => li.textContent?.includes('Séance 01'))
    if (!option) throw new Error('no session 01 in the picker')
    act(() => option.click())
    await settle()
    expect(page.column.textContent).toContain("L'auberge du Chaudron")
    let scrollTop = 400
    const writes: number[] = []
    Object.defineProperty(page.column, 'scrollTop', {
      configurable: true,
      get: () => scrollTop,
      set: (value: number) => {
        writes.push(value)
        scrollTop = value
      },
    })
    const scrollTo = vi.fn()
    page.column.scrollTo = scrollTo
    return { ...page, scrolled: () => ({ writes, scrollTo: scrollTo.mock.calls }) }
  }

  it('Entrée sur une autre séance: « ortie » from session 01 opens Mère Ortie, her callout and « Séance 02 »; the reading stays still', async () => {
    const page = await onSession01()
    ctrlK()
    type('ortie')
    expect(groupTitles()).toEqual(['PNJ'])
    const option = bar()?.querySelector('[role="option"]')
    expect(option?.textContent).toBe('MMère OrtieSéance 02 · La crypte — compte-rendu' + 'Herboriste de Combe-Grise, qui a soigné le groupe.')
    press('Enter')

    expect(bar()).toBeNull()
    const card = page.container.querySelector<HTMLElement>(`[aria-label="${BACK_TO_LIST_LABEL}"]`)?.closest('article')
    expect(card?.querySelector('h2')?.textContent).toBe('Mère Ortie')
    expect(card?.textContent).toContain('Séance 02 · La crypte — compte-rendu')
    expect(card?.textContent).toContain('Herboriste de Combe-Grise, qui a soigné le groupe.')
    expect(page.column.scrollTop).toBe(400)
    expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })
  })

  it('groups the results; ArrowDown from the last PJ makes the first PNJ active', async () => {
    // A copy of the vault with a PNJ whose name starts like the PJ Héloïse Brume.
    const page = await onSession01({
      prepare: (vault) => writeFile(join(vault, ADV, 'Personnages', 'Bastien.md'), '---\ntype: personnage\nrole: pnj\n---\n# Bastien\n'),
    })
    ctrlK()
    type('b')
    // « b » also finds the note « … barricade la porte. » (story 3.7), after the names.
    expect(groupTitles()).toEqual(['PJ', 'PNJ', 'Notes'])
    const names = optionNames()
    const lastPc = names.indexOf('Héloïse Brume')
    expect(lastPc).toBeGreaterThanOrEqual(0)
    expect(activeName()).toBe(names[0])
    for (let index = 0; index < lastPc; index += 1) press('ArrowDown')
    expect(activeName()).toBe('Héloïse Brume')
    press('ArrowDown')
    expect(activeName()).toBe('Bastien')
    expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })
  })

  it('Rafraîchissement: a session added that cites a new name, found at the next typing', async () => {
    const page = await onSession01()
    ctrlK()
    type('quarn')
    expect(optionNames()).toEqual([])

    const folder = `${ADV}/Séances/03 - Le retour`
    await mkdir(join(dir, folder), { recursive: true })
    await writeFile(join(dir, folder, 'Préparation.md'), '# Retour\n\n## Le port\n\nOn y croise [[Quarnelle]].\n')
    page.changes.push({ fileId: folder, removed: false, parents: [`${ADV}/Séances`] })
    const before = page.polls.length
    act(() => void window.dispatchEvent(new Event('online')))
    await settle(Promise.all(page.polls.slice(before)))

    type('quarn')
    expect(optionNames()).toEqual(['Quarnelle'])
    expect(groupTitles()).toEqual(['Aussi cités'])
    expect(bar()?.querySelector('[role="option"] mark')?.textContent).toBe('Quarnelle')
  })
})

describe('SessionPage: a place lists its PNJ and its sessions (story 2.6)', () => {
  const bar = () => document.querySelector<HTMLElement>(`[role="dialog"][aria-label="${SEARCH_LABEL}"]`)
  const field = () => {
    const input = bar()?.querySelector('input')
    if (!input) throw new Error('no search field')
    return input
  }
  const ctrlK = () => act(() => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true })))
  const type = (value: string) =>
    act(() => {
      const input = field()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  const press = (key: string) => act(() => void field().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })))
  const card = (page: Awaited<ReturnType<typeof mountedPage>>) => page.cardBack()?.closest('article') ?? null
  const section = (page: Awaited<ReturnType<typeof mountedPage>>, label: string) => card(page)?.querySelector<HTMLElement>(`section[aria-label="${label}"]`)
  const items = (element: HTMLElement | null | undefined) => [...(element?.querySelectorAll('li') ?? [])].map((li) => li.textContent)

  it('« combe », Entrée: the card of Combe-Grise lists Grimm Forgeval, « Séance 02 » and « Séance 01 »; the reading stays still', async () => {
    const page = await mountedPage()
    ctrlK()
    type('combe')
    expect(bar()?.querySelector('[role="option"]')?.textContent).toContain('Grimm Forgeval · Séances 02, 01')
    press('Enter')

    expect(card(page)?.querySelector('h2')?.textContent).toBe('Combe-Grise')
    expect(items(section(page, LINKED_NPCS_LABEL))).toEqual(['Grimm Forgeval'])
    expect(items(section(page, PLACE_SESSIONS_LABEL))).toEqual(["Séance 02 · La crypte", "Séance 01 · L'arrivée"])
    expect(page.column.scrollTop).toBe(400)
    expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })
  })

  it('« crypte », Entrée, then a click on Grimm Forgeval: his card opens in the panel, the reading stays still', async () => {
    const page = await mountedPage()
    ctrlK()
    type('crypte')
    press('Enter')
    expect(card(page)?.querySelector('h2')?.textContent).toBe('Crypte oubliée')
    expect(items(section(page, LINKED_NPCS_LABEL))).toEqual(['Gardien de cendre', 'Grimm Forgeval'])

    const grimm = [...(section(page, LINKED_NPCS_LABEL)?.querySelectorAll<HTMLElement>('button') ?? [])].find((b) => b.textContent === 'Grimm Forgeval')
    act(() => grimm?.click())
    expect(card(page)?.querySelector('h2')?.textContent).toBe('Grimm Forgeval')
    expect(page.column.scrollTop).toBe(400)
    expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })
  })
})

describe('SessionPage: « séance N » lists the PNJ and the places of the session (story 2.7)', () => {
  const bar = () => document.querySelector<HTMLElement>(`[role="dialog"][aria-label="${SEARCH_LABEL}"]`)
  const field = () => {
    const input = bar()?.querySelector('input')
    if (!input) throw new Error('no search field')
    return input
  }
  const ctrlK = () => act(() => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true })))
  const type = (value: string) =>
    act(() => {
      const input = field()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  const press = (key: string) => act(() => void field().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })))
  const groupTitles = () =>
    [...(bar()?.querySelectorAll('[role="group"]') ?? [])].map((group) => document.getElementById(group.getAttribute('aria-labelledby') ?? '')?.textContent)
  const card = (container: HTMLElement) => container.querySelector<HTMLElement>(`[aria-label="${BACK_TO_LIST_LABEL}"]`)?.closest('article') ?? null
  const rowNames = (element: HTMLElement | null) => [...(element?.querySelectorAll('li button') ?? [])].map((button) => button.querySelector('span span')?.textContent)

  /** The page on session 01 of the example vault, its reading column at `scrollTop = 400` with a spy. */
  async function onSession01() {
    const page = await mount()
    const picker = page.container.querySelector<HTMLElement>('[aria-haspopup="listbox"]')
    act(() => picker?.click())
    const option = [...page.container.querySelectorAll<HTMLElement>('[role="option"]')].find((li) => li.textContent?.includes('Séance 01'))
    if (!option) throw new Error('no session 01 in the picker')
    act(() => option.click())
    await settle()
    expect(page.column.textContent).toContain("L'auberge du Chaudron")
    let scrollTop = 400
    const writes: number[] = []
    Object.defineProperty(page.column, 'scrollTop', {
      configurable: true,
      get: () => scrollTop,
      set: (value: number) => {
        writes.push(value)
        scrollTop = value
      },
    })
    const scrollTo = vi.fn()
    page.column.scrollTo = scrollTo
    return { ...page, scrolled: () => ({ writes, scrollTo: scrollTo.mock.calls }) }
  }

  it('« séance 2 », Entrée from session 01: the card of session 02 lists Mère Ortie, a click opens her card; session 01 and the reading stay', async () => {
    const page = await onSession01()
    ctrlK()
    type('séance 2')
    expect(groupTitles()).toEqual(['Séances'])
    const option = bar()?.querySelector('[role="option"]')
    expect(option?.textContent).toBe(
      'Séance 02 · La crypte' + 'Gardien de cendre, Grimm Forgeval, Mère Ortie · Combe-Grise, Crypte oubliée · Plan du cimetière, Rat géant, Val-Morne',
    )
    press('Enter')

    expect(bar()).toBeNull()
    const sessionCard = card(page.container)
    expect(sessionCard?.querySelector('h2')?.textContent).toBe('Séance 02 · La crypte')
    expect([...(sessionCard?.querySelectorAll('h3') ?? [])].map((h) => h.textContent)).toEqual(['PNJ', 'Lieux', 'Factions', 'Aussi cités'])
    expect(rowNames(sessionCard)).toContain('Mère Ortie')
    expect(rowNames(sessionCard)).not.toContain('Héloïse Brume')
    expect(document.activeElement?.getAttribute('aria-label')).toBe(BACK_TO_LIST_LABEL)

    const ortie = [...(sessionCard?.querySelectorAll<HTMLElement>('li button') ?? [])].find((b) => b.textContent?.includes('Mère Ortie'))
    act(() => ortie?.click())
    expect(card(page.container)?.querySelector('h2')?.textContent).toBe('Mère Ortie')

    // The session shown is still 01, and the reading has not moved.
    expect(page.container.textContent).toContain("Séance 01 · L'arrivée")
    expect(page.column.textContent).toContain("L'auberge du Chaudron")
    expect(page.column.scrollTop).toBe(400)
    expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })
  })

  it('« ← » and Escape close the session card; « séance 99 » says that nothing matches', async () => {
    const page = await onSession01()
    ctrlK()
    type('séance 99')
    expect(bar()?.querySelector('[role="status"]')?.textContent).toBe(NO_SEARCH_RESULT)
    type('Séance2')
    press('Enter')
    expect(card(page.container)?.querySelector('h2')?.textContent).toBe('Séance 02 · La crypte')
    act(() => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    expect(card(page.container)).toBeNull()

    ctrlK()
    type('seance 02')
    press('Enter')
    act(() => card(page.container)?.querySelector<HTMLElement>(`[aria-label="${BACK_TO_LIST_LABEL}"]`)?.click())
    expect(card(page.container)).toBeNull()
    expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })
  })

  it('Rafraîchissement: the session card stays open while its session exists', async () => {
    const page = await onSession01()
    ctrlK()
    type('séance 2')
    press('Enter')

    const folder = `${ADV}/Séances/03 - Le retour`
    await mkdir(join(dir, folder), { recursive: true })
    await writeFile(join(dir, folder, 'Préparation.md'), '# Retour\n\n## Le port\n\nOn y croise [[Quarnelle]].\n')
    page.changes.push({ fileId: folder, removed: false, parents: [`${ADV}/Séances`] })
    const before = page.polls.length
    act(() => void window.dispatchEvent(new Event('online')))
    await settle(Promise.all(page.polls.slice(before)))
    expect(page.polls.length).toBeGreaterThan(before)
    expect(card(page.container)?.querySelector('h2')?.textContent).toBe('Séance 02 · La crypte')

    act(() => card(page.container)?.querySelector<HTMLElement>(`[aria-label="${BACK_TO_LIST_LABEL}"]`)?.click())
    ctrlK()
    type('séance 3')
    expect(bar()?.querySelector('[role="option"]')?.textContent).toBe('Séance 03 · Le retour' + 'Quarnelle')
  })
})

describe('SessionPage: a rule comes first and opens in the panel with its source (story 2.9)', () => {
  const bar = () => document.querySelector<HTMLElement>(`[role="dialog"][aria-label="${SEARCH_LABEL}"]`)
  const field = () => {
    const input = bar()?.querySelector('input')
    if (!input) throw new Error('no search field')
    return input
  }
  const ctrlK = () => act(() => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true })))
  const type = (value: string) =>
    act(() => {
      const input = field()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  const press = (key: string) => act(() => void field().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })))
  const groupTitles = () =>
    [...(bar()?.querySelectorAll('[role="group"]') ?? [])].map((group) => document.getElementById(group.getAttribute('aria-labelledby') ?? '')?.textContent)
  const card = (page: Awaited<ReturnType<typeof mountedPage>>) => page.cardBack()?.closest('article') ?? null

  it('« surprise », Entrée: the card « Attaque surprise » opens, « Règle maison » under its title; the reading stays still', async () => {
    const page = await mountedPage()
    ctrlK()
    type('surprise')
    expect(groupTitles()[0]).toBe('Règles')
    press('Enter')

    expect(bar()).toBeNull()
    const title = card(page)?.querySelector('h2')
    expect(title?.textContent).toBe('Attaque surprise')
    expect(title?.nextElementSibling?.textContent).toBe(HOUSE_RULE_LABEL)
    expect(card(page)?.textContent).toContain('Un personnage surpris ne peut pas agir au premier tour.')
    expect(document.activeElement).toBe(page.cardBack())
    expect(page.column.scrollTop).toBe(400)
    expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })

    // Escape closes it, as any card.
    act(() => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    expect(card(page)).toBeNull()
    expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })
  })

  it('a click on the link « Attaque surprise » of the reading opens the same card; the reading stays still', async () => {
    const page = await mountedPage()
    const link = [...page.column.querySelectorAll<HTMLElement>('button')].find((button) => button.textContent === 'Attaque surprise')
    if (!link) throw new Error('no link to Attaque surprise in the reading')
    act(() => link.click())

    const title = card(page)?.querySelector('h2')
    expect(title?.textContent).toBe('Attaque surprise')
    expect(title?.nextElementSibling?.textContent).toBe(HOUSE_RULE_LABEL)
    expect(page.column.scrollTop).toBe(400)
    expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })

    act(() => page.cardBack()?.click())
    expect(card(page)).toBeNull()
    expect(document.activeElement).toBe(link)
  })
})
