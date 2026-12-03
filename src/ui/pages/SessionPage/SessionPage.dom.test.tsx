// @vitest-environment happy-dom
import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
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
import { VaultError, type VaultErrorKind } from '../../../ports'
import { BACK_TO_LIST_LABEL } from '../../labels'
import { DETAILS_LABEL, NO_DIAGNOSTICS, NO_PREPARATION, READ_ERRORS, VAULT_STATUS_TITLE } from './messages'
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
  const sheet = useEntitySheet(cards)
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
