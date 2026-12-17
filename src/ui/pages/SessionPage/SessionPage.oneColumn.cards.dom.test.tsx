// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { DETAILS_LABEL, DRAWER_LABELS, SEARCH_LABEL } from '../../labels'
import { mountedPage } from './SessionPage.dom.testkit'

// Story 4.2 (J7): under 1 000 px a card opens in the drawer of the panel, and leaves with it. happy-dom
// computes no layout: these tests prove the state, the focus and that nothing writes the reading position.

type Page = Awaited<ReturnType<typeof mountedPage>>
type Side = 'outline' | 'panel'
const NO_WRITE = { writes: [], scrollTo: [] }

afterEach(async () => {
  document.body.innerHTML = ''
})

function barOf(page: Page) {
  const button = (side: Side) => [...page.container.querySelectorAll('button')].find((b) => b.textContent === DRAWER_LABELS[side]) as HTMLElement
  const isOpen = (side: Side) => {
    const drawer = document.getElementById(button(side).getAttribute('aria-controls') ?? '')
    return button(side).getAttribute('aria-expanded') === 'true' && drawer?.inert === false
  }
  const toggle = (side: Side) => act(() => button(side).click())
  const scrim = () => page.container.querySelector<HTMLElement>('[data-scrim]') as HTMLElement
  return { button, isOpen, toggle, scrim }
}

const press = (key: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  act(() => void (document.activeElement ?? document.body).dispatchEvent(event))
}

/** A link of the reading that opens a card, and the focus on it. */
function linkOf(page: Page) {
  const link = [...page.column.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent?.includes('Attaque surprise'))
  if (!link) throw new Error('no link in the reading')
  act(() => link.focus())
  return link
}

function searchAndChoose(query: string) {
  press('k', { ctrlKey: true })
  const input = document.querySelector<HTMLInputElement>(`[role="dialog"][aria-label="${SEARCH_LABEL}"] input`)
  if (!input) throw new Error('no search field')
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, query)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  press('Enter')
}

describe('SessionPage in one column: a card opens in the drawer of the panel (story 4.2)', () => {
  it('Lien: opens the drawer on the card; Escape closes the card, then the drawer, and the focus goes back to the link', async () => {
    const page = await mountedPage({ oneColumn: true })
    const bar = barOf(page)
    const link = linkOf(page)

    act(() => link.click())
    expect(bar.isOpen('panel')).toBe(true)
    expect(page.cardBack()).not.toBeNull()
    expect(document.activeElement).toBe(page.cardBack())

    press('Escape')
    expect(page.cardBack()).toBeNull()
    expect(bar.isOpen('panel')).toBe(true)
    expect(document.activeElement).not.toBe(document.body)
    expect(document.getElementById(bar.button('panel').getAttribute('aria-controls') ?? '')?.contains(document.activeElement)).toBe(true)

    press('Escape')
    expect(bar.isOpen('panel')).toBe(false)
    expect(document.activeElement).toBe(link)
    expect(page.scrolled()).toEqual(NO_WRITE)
  })

  it('Lien, tiroir du déroulé ouvert: it closes and the panel opens on the card', async () => {
    const page = await mountedPage({ oneColumn: true })
    const bar = barOf(page)
    bar.toggle('outline')
    expect(bar.isOpen('outline')).toBe(true)
    const link = linkOf(page)

    act(() => link.click())
    expect(bar.isOpen('outline')).toBe(false)
    expect(bar.isOpen('panel')).toBe(true)
    expect(page.cardBack()).not.toBeNull()
    expect(page.scrolled()).toEqual(NO_WRITE)
  })

  it('Ctrl+K: the result opens the drawer on the card; the second Escape gives the focus to what had it before Ctrl+K', async () => {
    const page = await mountedPage({ oneColumn: true })
    const bar = barOf(page)
    const link = linkOf(page)

    searchAndChoose('Grimm')
    expect(bar.isOpen('panel')).toBe(true)
    expect(page.cardBack()).not.toBeNull()

    press('Escape')
    expect(page.cardBack()).toBeNull()
    expect(bar.isOpen('panel')).toBe(true)
    press('Escape')
    expect(bar.isOpen('panel')).toBe(false)
    expect(document.activeElement).toBe(link)
    expect(page.scrolled()).toEqual(NO_WRITE)
  })

  it('« Détails »: opens the drawer on « État du grimoire »; the second Escape gives the focus back to « Détails »', async () => {
    const page = await mountedPage({ oneColumn: true })
    const bar = barOf(page)
    const details = page.details()
    expect(details.textContent).toBe(DETAILS_LABEL)
    act(() => details.focus())

    act(() => details.click())
    expect(bar.isOpen('panel')).toBe(true)
    expect(page.statusView()).not.toBeNull()

    press('Escape')
    expect(page.statusView()).toBeNull()
    press('Escape')
    expect(bar.isOpen('panel')).toBe(false)
    expect(document.activeElement).toBe(details)
  })

  it('Recherche par-dessus: the first Escape closes the search alone', async () => {
    const page = await mountedPage({ oneColumn: true })
    const bar = barOf(page)
    act(() => linkOf(page).click())
    press('k', { ctrlKey: true })
    expect(document.querySelector(`[role="dialog"][aria-label="${SEARCH_LABEL}"]`)).not.toBeNull()

    press('Escape')
    expect(document.querySelector(`[role="dialog"][aria-label="${SEARCH_LABEL}"]`)).toBeNull()
    expect(page.cardBack()).not.toBeNull()
    expect(bar.isOpen('panel')).toBe(true)
  })

  it.each([
    ['its button', (bar: ReturnType<typeof barOf>) => bar.toggle('panel')],
    ['the scrim', (bar: ReturnType<typeof barOf>) => act(() => void bar.scrim().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })))],
    ['the outline drawer opening', (bar: ReturnType<typeof barOf>) => bar.toggle('outline')],
  ])('Closing the drawer by %s closes the card: the panel reopens on its list, and Escape closes no card', async (_name, close) => {
    const page = await mountedPage({ oneColumn: true })
    const bar = barOf(page)
    act(() => linkOf(page).click())
    expect(page.cardBack()).not.toBeNull()

    close(bar)
    expect(page.cardBack()).toBeNull()
    expect(bar.isOpen('panel')).toBe(false)
    press('Escape')
    bar.toggle('panel')
    expect(page.cardBack()).toBeNull()
    expect(bar.isOpen('panel')).toBe(true)
    expect(page.scrolled()).toEqual(NO_WRITE)
  })

  it('A press on the scrim keeps the focus given back to the link: its mousedown moves no focus', async () => {
    const page = await mountedPage({ oneColumn: true })
    const bar = barOf(page)
    const link = linkOf(page)
    act(() => link.click())
    act(() => void bar.scrim().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })))
    expect(document.activeElement).toBe(link)

    // The browser's own mousedown on a scrim that takes no focus would send it to the body.
    const mousedown = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    act(() => void bar.scrim().dispatchEvent(mousedown))
    expect(mousedown.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(link)
    expect(page.scrolled()).toEqual(NO_WRITE)
  })

  it('Card from the list of the drawer opened by its button: as before, and the second Escape gives the focus to « Panneau »', async () => {
    const page = await mountedPage({ oneColumn: true })
    const bar = barOf(page)
    bar.toggle('panel')
    page.openCard('Grimm Forgeval')
    expect(page.cardBack()).not.toBeNull()

    press('Escape')
    expect(page.cardBack()).toBeNull()
    press('Escape')
    expect(bar.isOpen('panel')).toBe(false)
    expect(document.activeElement).toBe(bar.button('panel'))
  })

  it('Threshold: downwards the open card closes and no drawer opens; upwards the card stays in the panel', async () => {
    const page = await mountedPage({ oneColumn: false })
    page.openCard('Grimm Forgeval')
    expect(page.cardBack()).not.toBeNull()

    act(() => page.setOneColumn(true))
    expect(page.cardBack()).toBeNull()
    expect(barOf(page).isOpen('panel')).toBe(false)

    act(() => linkOf(page).click())
    expect(page.cardBack()).not.toBeNull()
    act(() => page.setOneColumn(false))
    expect(page.cardBack()).not.toBeNull()
    expect(page.scrolled()).toEqual(NO_WRITE)
  })
})
