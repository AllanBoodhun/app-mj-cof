// @vitest-environment happy-dom
import { appendFile, cp, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { act, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { LOCAL_ROOT_ID, localVaultReader } from '../../../adapters/local/localVaultReader'
import { createMemoryFileCache } from '../../../adapters/memory/memoryFileCache'
import { createMemoryLocalState, createMemoryLocalStore } from '../../../adapters/memory/memoryLocalState'
import { createMemoryNoteOutbox } from '../../../adapters/memory/memoryNoteOutbox'
import { createMemoryTabLock } from '../../../adapters/memory/memoryTabLock'
import { createMemoryVaultChanges } from '../../../adapters/memory/memoryVaultChanges'
import { createSessionApp, type SessionApp } from '../../../app/session'
import { CHOSEN_ADVENTURE, currentSessionKey, TAB_SCREEN_KEY, VaultError, type FileCache, type LocalState, type TabLock } from '../../../ports'
import { ADVENTURE_NEEDS_NETWORK, BACK_HOME_LABEL, DETAILS_LABEL, missingAdventureLabel, READ_ONLY_LABEL, HOUSE_RULE_LABEL, NO_SESSION_TO_LAUNCH, NOTE_FIELD_LABEL, SEARCH_LABEL, SESSION_PICKER_LABEL, SIGN_IN, STATUS_LINE, VAULT_STATUS_TITLE } from '../../labels'
import { SessionPage } from './SessionPage'

// The adventure home (story 3.8): which screen a tab opens on, and « Lancer la séance ».

/** Text of `element` without its `aria-hidden` parts. */
function shownText(element: Element | null): string | undefined {
  const copy = element?.cloneNode(true) as Element | undefined
  copy?.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove())
  return copy?.textContent ?? undefined
}

const FIXTURE = join(import.meta.dirname, '../../../../fixtures/vault-exemple')
const ADVENTURE = "La Crypte d'Essai"
const ADV = `Aventures/${ADVENTURE}`

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

let dir = ''
const roots: Root[] = []
afterEach(async () => {
  for (const root of roots.splice(0)) act(() => root.unmount())
  document.body.innerHTML = ''
  if (dir) await rm(dir, { recursive: true, force: true })
  dir = ''
})

async function settle() {
  await act(async () => {
    for (let round = 0; round < 20; round += 1) await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/** What the browser keeps for a device: the cache, `localStorage`, the lock of the tabs. */
interface Device {
  cache: FileCache
  store: ReturnType<typeof createMemoryLocalStore>
  lock: TabLock
  reader: ReturnType<typeof localVaultReader>
}

/** A device that already synced a copy of the example vault; `prepare` edits the copy first. */
async function device(prepare?: (dir: string) => Promise<void>): Promise<Device> {
  dir = await mkdtemp(join(tmpdir(), 'vault-'))
  await cp(FIXTURE, dir, { recursive: true })
  await prepare?.(dir)
  const result: Device = { cache: createMemoryFileCache(), store: createMemoryLocalStore(), lock: createMemoryTabLock(), reader: localVaultReader(dir) }
  await appOf(result, createMemoryLocalState()).sync(LOCAL_ROOT_ID)
  return result
}

/** Google and the network as a tab sees them: signed in and online unless said otherwise. */
interface Browser {
  signedIn: boolean
  online: boolean
}

function appOf({ cache, store, lock, reader }: Device, tab: LocalState, browser: Browser = { signedIn: true, online: true }): SessionApp {
  const changes = createMemoryVaultChanges()
  const state = store.tab()
  return createSessionApp({
    outbox: createMemoryNoteOutbox(),
    auth: {
      getToken: async () => 'token',
      signIn: async () => {
        browser.signedIn = true
      },
      isSignedIn: () => browser.signedIn,
      invalidate: () => {},
    },
    vault: { ...reader, startPageToken: changes.startPageToken, listChanges: changes.listChanges },
    cache,
    state,
    lock,
    tab,
    isOnline: () => browser.online,
  })
}

/** Opens a tab of `device` whose own state is `tab` (the same `tab` again is a reload). */
async function openTab(device: Device, tab: LocalState, browser?: Browser) {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  roots.push(root)
  act(() =>
    root.render(
      <StrictMode>
        <SessionPage app={appOf(device, tab, browser)} />
      </StrictMode>,
    ),
  )
  await settle()
  const buttons = () => [...container.querySelectorAll('button')]
  const button = (text: string) => buttons().find((b) => b.textContent?.includes(text))
  return {
    container,
    text: () => container.textContent ?? '',
    button,
    // From two adventures (story 3.10), the name is a menu button « Nom ▾ »: its title is read without the hidden mark.
    isHome: () => shownText(container.querySelector('h2')) === ADVENTURE && !container.querySelector('nav'),
    async click(text: string) {
      const target = button(text)
      if (!target) throw new Error(`no button « ${text} »`)
      await act(async () => target.click())
      await settle()
    },
    /** Picks session `label` in the session picker of the home. */
    async pick(label: string) {
      // The session picker, by its label, and its button, by the list it controls (story 3.10: the home has two menus).
      const list = [...container.querySelectorAll<HTMLElement>('[role="listbox"]')].find((l) => l.getAttribute('aria-label') === SESSION_PICKER_LABEL)
      const toggle = [...container.querySelectorAll<HTMLButtonElement>('button')].find((b) => list && b.getAttribute('aria-controls') === list.id)
      await act(async () => toggle?.click())
      const option = [...(list?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])].find((o) => o.textContent?.includes(label))
      if (!option) throw new Error(`no option « ${label} »`)
      await act(async () => option.click())
    },
    async close() {
      act(() => root.unmount())
      roots.splice(roots.indexOf(root), 1)
      container.remove()
      await settle()
    },
  }
}

describe('SessionPage: adventure home (story 3.8)', () => {
  it('Onglet neuf: the home, with « Précédemment » in plain text and the proposed session', async () => {
    const page = await openTab(await device(), createMemoryLocalState())
    expect(page.isHome()).toBe(true)
    expect(page.text()).toContain('Aventure.md · Dernier événement')
    expect(page.text()).toContain('rencontré le Gardien de cendre.')
    expect(page.text()).toContain('Aventure.md · Fils en suspens')
    expect(page.text()).toContain('Les Veilleurs gris surveillent-ils encore le village ?')
    // Links are plain text: no button opens a card, there is no panel.
    expect(page.button('Gardien de cendre')).toBeUndefined()
    expect(page.button('Lancer la séance 02 · La crypte')).toBeDefined()
    // No notes bar, no Ctrl+K.
    expect(page.container.querySelector(`[aria-label="${NOTE_FIELD_LABEL}"]`)).toBeNull()
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })))
    expect(page.container.querySelector(`[aria-label="${SEARCH_LABEL}"]`)).toBeNull()
  })

  it('Lancer, Rechargement en séance, ← Accueil: the tab keeps its screen across a reload', async () => {
    const vault = await device()
    const tab = createMemoryLocalState()
    const page = await openTab(vault, tab)
    await page.click('Lancer la séance 02')
    expect(page.isHome()).toBe(false)
    expect(page.text()).toContain('Le cimetière sous la lune')
    expect(tab.get(TAB_SCREEN_KEY)).toBe('session')

    await page.close()
    const reloaded = await openTab(vault, tab)
    expect(reloaded.isHome()).toBe(false)
    expect(reloaded.text()).toContain('Le cimetière sous la lune')
    // Another tab opened meanwhile opens on the home.
    const other = await openTab(vault, createMemoryLocalState())
    expect(other.isHome()).toBe(true)
    await other.close()

    await reloaded.click(BACK_HOME_LABEL)
    expect(reloaded.isHome()).toBe(true)
    expect(tab.get(TAB_SCREEN_KEY)).toBe('home')
    await reloaded.close()
    expect((await openTab(vault, tab)).isHome()).toBe(true)
  })

  it('Lancer une autre séance: the leading tab opens and keeps it', async () => {
    const vault = await device()
    const page = await openTab(vault, createMemoryLocalState())
    await page.pick("L'arrivée")
    expect(page.button("Lancer la séance 01 · L'arrivée")).toBeDefined()
    await page.click('Lancer la séance 01')
    expect(page.text()).toContain('Prologue sur la route')
    expect(vault.store.tab().get(currentSessionKey(ADVENTURE))).toBe('1')
  })

  it('Lecture seule: a read-only tab shows the session launched without keeping it', async () => {
    const vault = await device()
    const leader = await openTab(vault, createMemoryLocalState())
    await leader.click('Lancer la séance 02')
    const kept = vault.store.tab().get(currentSessionKey(ADVENTURE))
    const reader = await openTab(vault, createMemoryLocalState())
    expect(reader.isHome()).toBe(true)
    await reader.pick("L'arrivée")
    await reader.click('Lancer la séance 01')
    expect(reader.text()).toContain('Prologue sur la route')
    expect(vault.store.tab().get(currentSessionKey(ADVENTURE))).toBe(kept)
    expect(kept).not.toBe('1')
  })

  it('Aucune séance préparée: the button is disabled, with a message; « Précédemment » stays', async () => {
    const vault = await device(async (path) => {
      await rm(join(path, ADV, 'Séances'), { recursive: true })
    })
    const page = await openTab(vault, createMemoryLocalState())
    expect(page.isHome()).toBe(true)
    expect(page.text()).toContain('rencontré le Gardien de cendre.')
    expect(page.text()).toContain(NO_SESSION_TO_LAUNCH)
    expect(page.button('Lancer la séance')?.disabled).toBe(true)
  })

  it('Aventure.md sans sections: each block says so, the launch still works', async () => {
    const vault = await device(async (path) => {
      await writeFile(join(path, ADV, 'Aventure.md'), '---\ntype: aventure\n---\n\n# La Crypte\n')
    })
    const page = await openTab(vault, createMemoryLocalState())
    expect(page.text()).toContain('Rien sous « Dernier événement » dans Aventure.md')
    expect(page.text()).toContain('Rien sous « Fils en suspens » dans Aventure.md')
    await page.click('Lancer la séance 02')
    expect(page.text()).toContain('Le cimetière sous la lune')
  })

  it('Onglet neuf déconnecté: the status line offers to sign in, which refreshes « Précédemment » from Drive', async () => {
    const vault = await device()
    await writeFile(join(dir, ADV, 'Aventure.md'), '# La Crypte\n\n## Dernier événement\n\nLe Gardien est tombé.\n')
    const page = await openTab(vault, createMemoryLocalState(), { signedIn: false, online: true })
    expect(page.isHome()).toBe(true)
    expect(page.text()).toContain(STATUS_LINE.signedOut)
    // The cache first: the Aventure.md changed on Drive is not read yet.
    expect(page.text()).toContain('rencontré le Gardien de cendre.')
    await page.click(SIGN_IN)
    expect(page.isHome()).toBe(true)
    expect(page.text()).toContain('Le Gardien est tombé.')
    expect(page.text()).not.toContain('rencontré le Gardien de cendre.')
    expect(page.button(SIGN_IN)).toBeUndefined()
  })

  it('Hors ligne: the status line of the home says so', async () => {
    const page = await openTab(await device(), createMemoryLocalState(), { signedIn: false, online: false })
    expect(page.isHome()).toBe(true)
    expect(page.text()).toContain(STATUS_LINE.offline)
  })

  it('Détails: shows and hides « État du grimoire » on the home', async () => {
    const page = await openTab(await device(), createMemoryLocalState())
    expect(page.text()).not.toContain(VAULT_STATUS_TITLE)
    await page.click(DETAILS_LABEL)
    expect(page.text()).toContain(VAULT_STATUS_TITLE)
    expect(page.container.querySelector('form')).not.toBeNull()
    expect(page.text()).toContain("Lancer la séance 02 · La crypte")
    await page.click(DETAILS_LABEL)
    expect(page.text()).not.toContain(VAULT_STATUS_TITLE)
  })
})

describe('SessionPage: notes of the last session played on the home (story 3.9)', () => {
  const JOURNAL = join(ADV, 'Séances', '02 - La crypte', 'Journal.md')
  /** Texts of the items of the block « Séance NN · Journal », or null when there is none. */
  const journalItems = (container: HTMLElement) => {
    const source = [...container.querySelectorAll('p')].find((p) => p.textContent?.endsWith('· Journal'))
    if (!source) return null
    return [...(source.parentElement?.querySelectorAll('li') ?? [])].map((li) => li.textContent ?? '')
  }

  it('Vault d’exemple: « Séance 02 · Journal » after « Fils en suspens », before « Séance à lancer », marks and no ID', async () => {
    const page = await openTab(await device(), createMemoryLocalState())
    const text = page.text()
    expect(text.indexOf('Aventure.md · Fils en suspens')).toBeLessThan(text.indexOf('Séance 02 · Journal'))
    expect(text.indexOf('Séance 02 · Journal')).toBeLessThan(text.indexOf('Séance à lancer'))
    expect(journalItems(page.container)).toEqual([
      '20:41 · Le cimetière sous la lune · Deux rats géants, vite réglés.',
      `21:12 · La porte scellée · Lysandre crochète la serrure du premier coup.${HOUSE_RULE_LABEL}`,
      '21:58 · La salle du gardien · Le groupe fuit et barricade la porte.',
    ])
    expect(text).not.toContain('^n')
    expect(text).not.toContain('#regle-maison')
    // A note is plain text: no button, no link.
    expect(page.button('Lysandre crochète')).toBeUndefined()
    expect(page.container.querySelector('li a')).toBeNull()
  })

  it('Sans Journal.md: no block and no message', async () => {
    const vault = await device(async (path) => {
      await rm(join(path, JOURNAL))
    })
    const page = await openTab(vault, createMemoryLocalState())
    expect(page.isHome()).toBe(true)
    expect(journalItems(page.container)).toBeNull()
    expect(page.text()).not.toContain('· Journal')
    // Nothing between « Fils en suspens » and the session picker.
    expect(page.text()).toContain('surveillent-ils encore le village ?Séance à lancer')
    expect(page.button('Lancer la séance 02 · La crypte')).toBeDefined()
  })

  it('Ligne brute: a heading and a sentence show as written, in their place', async () => {
    const vault = await device(async (path) => {
      await appendFile(join(path, JOURNAL), '## Combat\nLe gardien hurle.\n- 22:10 · La salle du gardien · Ils reviennent. ^nk3fd10\n')
    })
    const items = journalItems((await openTab(vault, createMemoryLocalState())).container)
    expect(items?.slice(3)).toEqual(['## Combat', 'Le gardien hurle.', '22:10 · La salle du gardien · Ils reviennent.'])
  })

  it('Rafraîchissement: a note added to the journal on Drive shows at the end of the block', async () => {
    const vault = await device()
    await appendFile(join(dir, JOURNAL), '- 22:30 · La salle du gardien · Le gardien se relève. ^nk3fe01\n')
    const page = await openTab(vault, createMemoryLocalState(), { signedIn: false, online: true })
    // The cache first: the note added on Drive is not read yet.
    expect(journalItems(page.container)).toHaveLength(3)
    await page.click(SIGN_IN)
    expect(page.isHome()).toBe(true)
    expect(journalItems(page.container)?.at(-1)).toBe('22:30 · La salle du gardien · Le gardien se relève.')
  })
})

describe('SessionPage: choosing the adventure on the home (story 3.10)', () => {
  const PUITS = 'Le Puits Oublié'
  /** The heading of the home, without the ▾ of the menu. */
  const title = (container: HTMLElement) => container.querySelector('h2')?.textContent?.replace('▾', '') ?? null
  /** The menu of the adventures: its button in the heading, its options. */
  const adventureMenu = (container: HTMLElement) => ({
    button: container.querySelector<HTMLButtonElement>('h2 button'),
    options: () => [...(container.querySelector('ul[role="listbox"]')?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])],
  })
  async function choose(container: HTMLElement, name: string) {
    const menu = adventureMenu(container)
    await act(async () => menu.button?.click())
    const option = menu.options().find((o) => o.textContent?.startsWith(name))
    if (!option) throw new Error(`no adventure « ${name} »`)
    await act(async () => option.click())
    await settle()
  }

  it('Une aventure: the name is a plain heading, without menu', async () => {
    const vault = await device(async (path) => {
      await rm(join(path, 'Aventures', PUITS), { recursive: true })
    })
    const page = await openTab(vault, createMemoryLocalState())
    expect(page.container.querySelector('h2')?.textContent).toBe(ADVENTURE)
    expect(adventureMenu(page.container).button).toBeNull()
  })

  it('Onglet neuf: « La Crypte d’Essai » opens with a menu listing « Le Puits Oublié », without diagnostic of the adventures', async () => {
    const page = await openTab(await device(), createMemoryLocalState())
    expect(title(page.container)).toBe(ADVENTURE)
    const menu = adventureMenu(page.container)
    await act(async () => menu.button?.click())
    expect(menu.options().map((o) => o.textContent)).toEqual([`${ADVENTURE}ouverte`, PUITS])
    await page.click(DETAILS_LABEL)
    expect(page.text()).toContain(VAULT_STATUS_TITLE)
    expect(page.text()).not.toContain('aventures trouvées')
  })

  it('Choix réussi: choosing B shows the home of B, and the session launched is B’s', async () => {
    const page = await openTab(await device(), createMemoryLocalState())
    await choose(page.container, PUITS)
    expect(title(page.container)).toBe(PUITS)
    expect(page.text()).toContain("accepté la corde d'Ombeline")
    expect(page.text()).not.toContain('Gardien de cendre')
    await page.click('Lancer la séance 01 · La descente')
    expect(page.text()).toContain("La corde d'Ombeline")
  })

  it('Choix en échec: Drive refuses during the sync, A stays shown, with the error of the sync', async () => {
    const vault = await device()
    const real = vault.reader
    let fail = false
    vault.reader = {
      ...real,
      readText: async (id) => {
        if (fail) throw new VaultError('rate-limited')
        return real.readText(id)
      },
    }
    const page = await openTab(vault, createMemoryLocalState())
    fail = true
    await choose(page.container, PUITS)
    expect(title(page.container)).toBe(ADVENTURE)
    expect(page.text()).toContain('rencontré le Gardien de cendre.')
    expect(page.text()).toContain(STATUS_LINE.readErrors['rate-limited'])
    expect(vault.store.tab().get(CHOSEN_ADVENTURE)).toBeNull()
  })

  it('Onglet non meneur: the adventures are inactive, with « Une autre fenêtre mène la séance. »', async () => {
    const vault = await device()
    await openTab(vault, createMemoryLocalState())
    const second = await openTab(vault, createMemoryLocalState())
    await act(async () => adventureMenu(second.container).button?.click())
    expect(second.text()).toContain(READ_ONLY_LABEL)
    expect(adventureMenu(second.container).options().every((o) => o.getAttribute('aria-disabled') === 'true')).toBe(true)
    await act(async () => adventureMenu(second.container).options()[1].click())
    await settle()
    expect(title(second.container)).toBe(ADVENTURE)
  })

  it('Hors ligne: the adventures are inactive, with « Changer d’aventure demande le réseau. »', async () => {
    const page = await openTab(await device(), createMemoryLocalState(), { signedIn: true, online: false })
    await act(async () => adventureMenu(page.container).button?.click())
    expect(page.text()).toContain(ADVENTURE_NEEDS_NETWORK)
  })

  it('Gardée disparue: the first adventure opens, the home says which one left, until the next full sync', async () => {
    const vault = await device()
    vault.store.tab().set(CHOSEN_ADVENTURE, 'Disparue')
    const page = await openTab(vault, createMemoryLocalState())
    expect(title(page.container)).toBe(ADVENTURE)
    expect(page.text()).toContain(missingAdventureLabel('Disparue', ADVENTURE))
    expect(vault.store.tab().get(CHOSEN_ADVENTURE)).toBe(ADVENTURE)

    await page.close()
    const reopened = await openTab(vault, createMemoryLocalState())
    expect(title(reopened.container)).toBe(ADVENTURE)
    expect(reopened.text()).not.toContain('plus dans le grimoire')
  })
})
