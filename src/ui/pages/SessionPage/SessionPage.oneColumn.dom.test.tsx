// @vitest-environment happy-dom
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DRAWER_LABELS, SEARCH_LABEL, VAULT_STATUS_TITLE } from '../../labels'
import { anchorBlocks, READING_REGIONS_SELECTOR } from '../../organisms/ReadingColumn'
import { mount, mountedPage, PREPARATIONS } from './SessionPage.dom.testkit'
import { settle } from './SessionPage.testkit'

// Under 1 000 px (AD-16): the reading alone, the outline and the panel in drawers. `matchMedia` is
// replaced by the testkit (`oneColumn`): no CSS here. happy-dom computes no layout: these tests prove
// that nothing writes the reading position but the gestures of AD-15, not where a pixel lands.

type Page = Awaited<ReturnType<typeof mountedPage>>

const NO_WRITE = { writes: [], scrollTo: [] }

/** The bar, its buttons, the drawers and the scrim of the page. */
function drawersOf(page: Page) {
  const button = (side: 'outline' | 'panel') =>
    [...page.container.querySelectorAll('button')].find((b) => b.textContent === DRAWER_LABELS[side]) ?? null
  const drawer = (side: 'outline' | 'panel') => {
    const id = button(side)?.getAttribute('aria-controls')
    const found = id ? document.getElementById(id) : null
    if (!found) throw new Error(`no drawer for ${side}`)
    return found
  }
  const toggle = (side: 'outline' | 'panel') => {
    const found = button(side)
    if (!found) throw new Error(`no « ${DRAWER_LABELS[side]} »`)
    act(() => found.click())
  }
  const isOpen = (side: 'outline' | 'panel') => button(side)?.getAttribute('aria-expanded') === 'true' && !drawer(side).inert
  const scrim = () => page.container.querySelector<HTMLElement>('[data-scrim]')
  return { button, drawer, toggle, isOpen, scrim }
}

/** Presses `key` where the focus is, as the keyboard would. */
function press(key: string, init: KeyboardEventInit = {}) {
  const target = document.activeElement ?? document.body
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  act(() => void target.dispatchEvent(event))
}
const pressEscape = () => press('Escape')

/** The button of a scene in the outline. */
function outlineStep(page: Page, title: string) {
  const step = [...page.container.querySelectorAll('nav button')].find((button) => button.textContent?.includes(title))
  if (!(step instanceof HTMLElement)) throw new Error(`no outline step ${title}`)
  return step
}

/** The button of the session picker, in the outline. */
const pickerButton = (page: Page) => {
  const button = page.container.querySelector<HTMLElement>('[aria-haspopup="listbox"]')
  if (!button) throw new Error('no session picker')
  return button
}

describe('SessionPage in one column: the bar and its two drawers (story 4.1)', () => {
  it('Une colonne: the bar shows « Déroulé » and « Panneau », both drawers closed and out of reach', async () => {
    const page = await mountedPage({ oneColumn: true })
    const d = drawersOf(page)

    expect(d.button('outline')?.getAttribute('aria-expanded')).toBe('false')
    expect(d.button('panel')?.getAttribute('aria-expanded')).toBe('false')
    expect(d.drawer('outline').inert).toBe(true)
    expect(d.drawer('panel').inert).toBe(true)
    // Same content as the columns: the outline with its scenes, the panel with its rows.
    expect(d.drawer('outline').querySelector('nav')).not.toBeNull()
    expect(d.drawer('panel').querySelector('aside')).not.toBeNull()
    expect(page.column.textContent).toContain('Le cimetière sous la lune')
  })

  it('Trois colonnes: over the threshold, neither bar nor scrim, and the columns are not drawers', async () => {
    const page = await mountedPage({ oneColumn: false })
    const d = drawersOf(page)

    expect(d.button('outline')).toBeNull()
    expect(d.button('panel')).toBeNull()
    expect(d.scrim()).toBeNull()
    expect(page.container.querySelector('nav')?.closest('[inert]')).toBeNull()
    expect(page.container.querySelector('aside')?.closest('[inert]')).toBeNull()
  })

  it('Un à la fois: opening a drawer closes the other; the focus enters it, then comes back to its button; the reading never moves', async () => {
    const page = await mountedPage({ oneColumn: true })
    const d = drawersOf(page)

    d.toggle('panel')
    expect(d.isOpen('panel')).toBe(true)
    expect(document.activeElement).toBe(d.drawer('panel'))

    d.toggle('outline')
    expect(d.isOpen('outline')).toBe(true)
    expect(d.isOpen('panel')).toBe(false)
    expect(document.activeElement).toBe(d.drawer('outline'))

    d.toggle('outline')
    expect(d.isOpen('outline')).toBe(false)
    expect(document.activeElement).toBe(d.button('outline'))

    expect(page.scrolled()).toEqual(NO_WRITE)
  })

  it('Panneau: closed by its own button, then by Escape alone; the reading never moves', async () => {
    const page = await mountedPage({ oneColumn: true })
    const d = drawersOf(page)

    d.toggle('panel')
    d.toggle('panel')
    expect(d.isOpen('panel')).toBe(false)
    expect(document.activeElement).toBe(d.button('panel'))

    d.toggle('panel')
    pressEscape()
    expect(d.isOpen('panel')).toBe(false)
    expect(document.activeElement).toBe(d.button('panel'))
    expect(page.scrolled()).toEqual(NO_WRITE)
  })

  it('Sans préparation: « État du grimoire » is the reading, and there is no bar nor drawer to open', async () => {
    const { container, column } = await mount({
      oneColumn: true,
      prepare: async (vault) => {
        for (const path of PREPARATIONS) await rm(join(vault, path))
      },
    })

    expect(column.textContent).toContain(VAULT_STATUS_TITLE)
    const labels = [...container.querySelectorAll('button')].map((button) => button.textContent)
    expect(labels).not.toContain(DRAWER_LABELS.outline)
    expect(labels).not.toContain(DRAWER_LABELS.panel)
    expect(container.querySelector('[data-scrim]')).toBeNull()
  })

  it('« n », tiroir ouvert: the drawer closes and the focus stays where the shortcut put it', async () => {
    const page = await mountedPage({ oneColumn: true })
    const d = drawersOf(page)
    d.toggle('panel')

    press('n')

    expect(d.isOpen('panel')).toBe(false)
    expect(document.activeElement).not.toBe(d.button('panel'))
    expect(document.activeElement?.tagName).toBe('INPUT')
    expect(page.scrolled()).toEqual(NO_WRITE)
  })

  it('Recherche par-dessus le tiroir: a press on the scrim closes the search alone', async () => {
    const page = await mountedPage({ oneColumn: true })
    const d = drawersOf(page)
    d.toggle('panel')
    press('k', { ctrlKey: true })
    const search = () => page.container.ownerDocument.querySelector(`[role="dialog"][aria-label="${SEARCH_LABEL}"]`)
    expect(search()).not.toBeNull()
    const scrim = d.scrim()
    if (!scrim) throw new Error('no scrim')

    // As the browser does for a press: `pointerdown`, then `mousedown`.
    act(() => void scrim.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })))
    act(() => void scrim.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })))

    expect(search()).toBeNull()
    expect(d.isOpen('panel')).toBe(true)
    expect(page.scrolled()).toEqual(NO_WRITE)
  })

  it('Choisir une scène: the reading jumps to it, the drawer closes and the focus comes back to « Déroulé »', async () => {
    const page = await mountedPage({ oneColumn: true })
    const d = drawersOf(page)
    d.toggle('outline')

    act(() => outlineStep(page, 'La porte scellée').click())

    expect(d.isOpen('outline')).toBe(false)
    expect(document.activeElement).toBe(d.button('outline'))
    // The one write: the gesture of the outline.
    expect(page.scrolled().writes).toEqual([])
    expect(page.scrolled().scrollTo).toHaveLength(1)
  })

  it('Choisir une séance: another session from the picker of the drawer closes it', async () => {
    const page = await mountedPage({ oneColumn: true })
    const d = drawersOf(page)
    d.toggle('outline')
    act(() => pickerButton(page).click())
    const option = [...page.container.querySelectorAll('[role="option"]')].find((li) => li.textContent?.includes("L'arrivée"))
    if (!(option instanceof HTMLElement)) throw new Error('no session 01 in the picker')

    act(() => option.click())
    await page.settleSyncs()
    await settle()

    expect(d.isOpen('outline')).toBe(false)
    expect(page.column.textContent).not.toContain('Le cimetière sous la lune')
  })

  it('Voile: a touch on the scrim closes the drawer, and goes no further', async () => {
    const page = await mountedPage({ oneColumn: true })
    const d = drawersOf(page)
    d.toggle('panel')
    const scrim = d.scrim()
    if (!scrim) throw new Error('no scrim')

    const touch = new PointerEvent('pointerdown', { bubbles: true, cancelable: true })
    act(() => void scrim.dispatchEvent(touch))

    expect(d.isOpen('panel')).toBe(false)
    expect(document.activeElement).toBe(d.button('panel'))
    expect(page.scrolled()).toEqual(NO_WRITE)
  })

  it('Échap, fiche ouverte: the first Escape closes the card, the second the drawer', async () => {
    const page = await mountedPage({ oneColumn: true })
    const d = drawersOf(page)
    d.toggle('panel')
    page.openCard('Grimm Forgeval')
    expect(page.cardBack()).not.toBeNull()

    pressEscape()
    expect(page.cardBack()).toBeNull()
    expect(d.isOpen('panel')).toBe(true)

    pressEscape()
    expect(d.isOpen('panel')).toBe(false)
    expect(document.activeElement).toBe(d.button('panel'))
    expect(page.scrolled()).toEqual(NO_WRITE)
  })

  it('Échap, liste des séances ouverte: the first Escape closes the list, the second the drawer', async () => {
    const page = await mountedPage({ oneColumn: true })
    const d = drawersOf(page)
    d.toggle('outline')
    act(() => pickerButton(page).click())
    const list = page.container.querySelector<HTMLElement>('[role="listbox"]')
    expect(list?.hidden).toBe(false)

    pressEscape()
    expect(list?.hidden).toBe(true)
    expect(d.isOpen('outline')).toBe(true)

    pressEscape()
    expect(d.isOpen('outline')).toBe(false)
    expect(page.scrolled()).toEqual(NO_WRITE)
  })

  it('Seuil franchi: upwards the open drawer is gone; downwards none opens on its own; the reading never moves', async () => {
    const page = await mountedPage({ oneColumn: true })
    const d = drawersOf(page)
    d.toggle('panel')

    page.setOneColumn(false)
    expect(d.button('panel')).toBeNull()
    expect(d.scrim()).toBeNull()
    expect(page.container.querySelector('aside')?.closest('[inert]')).toBeNull()

    page.setOneColumn(true)
    expect(d.isOpen('outline')).toBe(false)
    expect(d.isOpen('panel')).toBe(false)
    expect(page.scrolled()).toEqual(NO_WRITE)
  })
})

/** A `ResizeObserver` the test fires by hand, as the browser would after layout. */
class FakeResizeObserver {
  static active = new Set<FakeResizeObserver>()
  private readonly callback: ResizeObserverCallback
  constructor(callback: ResizeObserverCallback) {
    this.callback = callback
  }
  observe() {
    FakeResizeObserver.active.add(this)
  }
  unobserve() {}
  disconnect() {
    FakeResizeObserver.active.delete(this)
  }
  static fire() {
    act(() => {
      for (const observer of FakeResizeObserver.active) observer.callback([], observer as unknown as ResizeObserver)
    })
  }
}

describe('SessionPage: a change of width of the reading keeps the same block at the top (AD-15, story 4.1)', () => {
  const realObserver = window.ResizeObserver
  afterEach(() => {
    window.ResizeObserver = realObserver
    FakeResizeObserver.active.clear()
    vi.restoreAllMocks()
  })

  /**
   * A layout of the reading where every block has the same height, taller when the column is narrower:
   * block `i` (in reading order) has its top at `i × height − scrollTop`.
   */
  async function laidOutPage() {
    window.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver
    const page = await mountedPage()
    const layout = { width: 600 }
    const height = () => (layout.width >= 600 ? 100 : 160)
    const blocks = [...page.column.querySelectorAll(READING_REGIONS_SELECTOR)].flatMap((region) => anchorBlocks(region))
    const rect = (top: number, bottom: number, width = layout.width) => ({ top, bottom, width, height: bottom - top }) as DOMRect
    const blockTop = (index: number) => index * height() - page.column.scrollTop
    page.measured.mockImplementation(() => rect(0, 800))
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const index = blocks.indexOf(this)
      if (index >= 0) return rect(blockTop(index), blockTop(index) + height())
      if (this.matches(READING_REGIONS_SELECTOR)) {
        const own = anchorBlocks(this).map((block) => blocks.indexOf(block))
        return rect(blockTop(Math.min(...own)), blockTop(Math.max(...own)) + height())
      }
      return rect(0, 0)
    })
    return { page, layout, blockTop, blocks }
  }

  it('the anchor of the last measure is put back when the width changes, and only then', async () => {
    const { page, layout, blockTop, blocks } = await laidOutPage()
    expect(blocks.length).toBeGreaterThan(4)
    page.column.scrollTop = 350
    // The observer's first report: the width it now knows; the anchor is measured on it (block 3, 50 px above the top).
    FakeResizeObserver.fire()
    const before = page.scrolled().writes.length
    expect(blockTop(3)).toBe(-50)

    layout.width = 400
    FakeResizeObserver.fire()

    expect(page.scrolled().writes.slice(before)).toEqual([3 * 160 + 50])
    expect(blockTop(3)).toBe(-50)

    // Same width (the height of the column changed): nothing written.
    FakeResizeObserver.fire()
    expect(page.scrolled().writes.slice(before)).toHaveLength(1)
    expect(page.scrolled().scrollTo).toEqual([])
  })

  it('a measure of a frame of `resize` on the new width does not replace the anchor before the observer puts it back', async () => {
    const { page, layout, blockTop } = await laidOutPage()
    page.column.scrollTop = 350
    FakeResizeObserver.fire()

    layout.width = 400
    act(() => void window.dispatchEvent(new Event('resize')))
    await act(() => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined))))
    FakeResizeObserver.fire()

    expect(blockTop(3)).toBe(-50)
  })
})
