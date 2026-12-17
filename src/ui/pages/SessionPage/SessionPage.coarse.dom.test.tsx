// @vitest-environment happy-dom
import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { BACK_HOME_LABEL, DETAILS_LABEL, DRAWER_LABELS, NOTE_FIELD_LABEL, SEARCH_LABEL, SEARCH_OPEN_LABEL } from '../../labels'
import { mountedPage } from './SessionPage.dom.testkit'

// Story 4.3 (R17.4): a finger as main pointer (AD-16). happy-dom reads no CSS: `matchMedia` is replaced by
// the testkit, and these tests prove the page (the bar, « n », the magnifier, the search), not a pixel.

type Page = Awaited<ReturnType<typeof mountedPage>>
const NO_WRITE = { writes: [], scrollTo: [] }

const field = (page: Page) => page.container.querySelector<HTMLInputElement>(`input[aria-label="${NOTE_FIELD_LABEL}"]`)
const magnifier = (page: Page) => [...page.header.querySelectorAll('button')].find((b) => b.textContent === SEARCH_OPEN_LABEL) ?? null
const searchBar = () => document.querySelector<HTMLElement>(`[role="dialog"][aria-label="${SEARCH_LABEL}"]`)

function press(key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  act(() => void (document.activeElement ?? document.body).dispatchEvent(event))
  return event
}

function typeInto(input: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const searchFor = (query: string) => {
  const input = searchBar()?.querySelector('input')
  if (!input) throw new Error('no search field')
  typeInto(input, query)
  press('Enter')
}

describe('SessionPage on a device whose main pointer is a finger (story 4.3)', () => {
  it.each([false, true])('Tablette (oneColumn %s): no notes bar, « n » does nothing, a magnifier before « Détails »', async (oneColumn) => {
    const page = await mountedPage({ coarse: true, oneColumn })
    expect(field(page)).toBeNull()

    const n = press('n')
    expect(n.defaultPrevented).toBe(false)
    expect(document.activeElement?.tagName).not.toBe('INPUT')

    const labels = [...page.header.querySelectorAll('button')].map((b) => b.textContent)
    expect(labels.slice(-2)).toEqual([SEARCH_OPEN_LABEL, DETAILS_LABEL])
    expect(page.scrolled()).toEqual(NO_WRITE)
  })

  it('Portable, pointeur fin: the bar and « n » are there, without a magnifier', async () => {
    const page = await mountedPage({ coarse: false, oneColumn: true })
    expect(field(page)).not.toBeNull()
    expect(magnifier(page)).toBeNull()
    const n = press('n')
    expect(n.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(field(page))
  })

  it('Pas de matchMedia truqué: the bar is there (the pointer is fine by default)', async () => {
    const page = await mountedPage()
    expect(field(page)).not.toBeNull()
    expect(magnifier(page)).toBeNull()
  })

  it('Loupe: opens the search over everything; a result opens its card in the drawer; the reading never moves', async () => {
    const page = await mountedPage({ coarse: true, oneColumn: true })
    const open = magnifier(page)
    act(() => open?.focus())
    act(() => open?.click())
    expect(searchBar()).not.toBeNull()

    searchFor('Grimm')
    expect(searchBar()).toBeNull()
    expect(page.cardBack()).not.toBeNull()
    const panel = [...page.container.querySelectorAll('button')].find((b) => b.textContent === DRAWER_LABELS.panel)
    expect(panel?.getAttribute('aria-expanded')).toBe('true')
    expect(page.scrolled()).toEqual(NO_WRITE)
  })

  it('Loupe, search closed without a choice: the focus comes back to « Chercher »', async () => {
    const page = await mountedPage({ coarse: true })
    const open = magnifier(page)
    act(() => open?.click())
    expect(searchBar()).not.toBeNull()

    press('Escape')
    expect(searchBar()).toBeNull()
    expect(document.activeElement).toBe(open)
    expect(page.scrolled()).toEqual(NO_WRITE)
  })

  it('Ctrl+K still opens the same search with a keyboard plugged in', async () => {
    const page = await mountedPage({ coarse: true })
    press('k', { ctrlKey: true })
    expect(searchBar()).not.toBeNull()
    expect(magnifier(page)).not.toBeNull()
  })

  it('The pointer changes: the bar leaves and the magnifier comes, then the reverse; the text typed comes back, nothing is sent', async () => {
    const page = await mountedPage({ coarse: false })
    typeInto(field(page) as HTMLInputElement, 'Une note qui attend')

    act(() => page.setCoarse(true))
    expect(field(page)).toBeNull()
    expect(magnifier(page)).not.toBeNull()

    act(() => page.setCoarse(false))
    expect(field(page)?.value).toBe('Une note qui attend')
    expect(magnifier(page)).toBeNull()
    expect(page.statusLine()).not.toMatch(/en attente/)
  })

  it('The home has no magnifier, and « n » keeps a drawer open on a device whose pointer is a finger', async () => {
    const page = await mountedPage({ coarse: true, oneColumn: true })
    const buttonWith = (text: string) => [...page.container.querySelectorAll('button')].find((b) => b.textContent?.includes(text))
    act(() => buttonWith(DRAWER_LABELS.outline)?.click())
    press('n')
    expect(buttonWith(DRAWER_LABELS.outline)?.getAttribute('aria-expanded')).toBe('true')

    act(() => buttonWith(BACK_HOME_LABEL)?.click())
    expect(page.container.querySelector('nav')).toBeNull()
    expect(buttonWith(SEARCH_OPEN_LABEL)).toBeUndefined()
  })

  it('Loupe, three columns: a result opens its card in the panel, without a drawer', async () => {
    const page = await mountedPage({ coarse: true, oneColumn: false })
    act(() => magnifier(page)?.click())
    searchFor('Grimm')
    expect(page.cardBack()).not.toBeNull()
    expect([...page.container.querySelectorAll('button')].some((b) => b.textContent === DRAWER_LABELS.panel)).toBe(false)
    expect(page.scrolled()).toEqual(NO_WRITE)
  })

  it('Loupe, a drawer open: the search comes over it and the drawer stays open when the search closes', async () => {
    const page = await mountedPage({ coarse: true, oneColumn: true })
    const outline = [...page.container.querySelectorAll('button')].find((b) => b.textContent === DRAWER_LABELS.outline)
    act(() => outline?.click())
    act(() => magnifier(page)?.click())
    expect(searchBar()).not.toBeNull()

    press('Escape')
    expect(searchBar()).toBeNull()
    expect(outline?.getAttribute('aria-expanded')).toBe('true')
  })
})
