// @vitest-environment happy-dom
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { BACK_TO_LIST_LABEL, HOUSE_RULE_LABEL, LINKED_NPCS_LABEL, NO_SEARCH_RESULT, PLACE_SESSIONS_LABEL, SEARCH_LABEL } from '../../labels'
import { ADV, mount, mountedPage, PREPARATIONS, type MountOptions } from './SessionPage.dom.testkit'
import { dir, settle } from './SessionPage.testkit'

// Ctrl+K in the session page (stories 2.4, 2.5, 2.6, 2.7, 2.9), moved out of `SessionPage.dom.test.tsx`.
// happy-dom computes no layout: these tests prove that nothing writes the scroll position of the reading.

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
