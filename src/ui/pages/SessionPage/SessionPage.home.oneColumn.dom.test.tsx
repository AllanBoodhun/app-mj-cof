// @vitest-environment happy-dom
import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { BACK_HOME_LABEL, DETAILS_LABEL, DRAWER_LABELS, SESSION_PICKER_LABEL } from '../../labels'
import { mountedPage } from './SessionPage.dom.testkit'

// Story 4.4 (R17.5): the home under 1 000 px. happy-dom reads no SCSS: the sizes and the width of the page
// are measured on Pages; here, the behavior at the finger and the same screen on both sides of the threshold.

type Page = Awaited<ReturnType<typeof mountedPage>>

const buttonWith = (page: Page, text: string) => [...page.container.querySelectorAll('button')].find((b) => b.textContent?.includes(text))

/** The home, reached from the outline drawer of the session screen. */
async function homeOf(page: Page) {
  act(() => buttonWith(page, DRAWER_LABELS.outline)?.click())
  act(() => buttonWith(page, BACK_HOME_LABEL)?.click())
  expect(page.container.querySelector('nav')).toBeNull()
}

const pickerList = (page: Page) =>
  [...page.container.querySelectorAll<HTMLElement>('[role="listbox"]')].find((l) => l.getAttribute('aria-label') === SESSION_PICKER_LABEL)

describe('SessionPage: the home in one column (story 4.4)', () => {
  it('Targets of the home carry the touch size; the picker of the session screen does not', async () => {
    const page = await mountedPage({ oneColumn: true })
    const outlinePicker = page.container.querySelector('[aria-haspopup="listbox"]')?.parentElement
    expect(outlinePicker?.className).not.toMatch(/touch/)
    expect(page.header.querySelector('[class*="touch"]')).toBeNull()

    await homeOf(page)
    const picker = pickerList(page)?.parentElement
    expect(picker?.className).toMatch(/touch/)
    // The status line of the home: its two buttons, « Détails » among them, are inside the line that carries the class.
    const line = page.container.querySelector('[class*="line"][class*="touch"]')
    expect(line).not.toBeNull()
    expect([...(line?.querySelectorAll('button') ?? [])].some((b) => b.textContent === DETAILS_LABEL)).toBe(true)
    expect(buttonWith(page, 'Lancer la séance')?.className).toMatch(/launchButton/)
  })

  it('A touch on an option chooses the session, the list closes, and « Lancer » launches that one', async () => {
    const page = await mountedPage({ oneColumn: true })
    await homeOf(page)
    const list = pickerList(page)
    const toggle = [...page.container.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.getAttribute('aria-controls') === list?.id)
    act(() => toggle?.click())
    expect(list?.hidden).toBe(false)
    const option = [...(list?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])].find((o) => o.textContent?.includes("L'arrivée"))
    act(() => option?.click())

    expect(list?.hidden).toBe(true)
    expect(buttonWith(page, "Lancer la séance 01 · L'arrivée")).toBeDefined()
  })

  it('A touch outside the list closes it and chooses nothing', async () => {
    const page = await mountedPage({ oneColumn: true })
    await homeOf(page)
    const list = pickerList(page)
    const toggle = [...page.container.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.getAttribute('aria-controls') === list?.id)
    const before = toggle?.textContent
    act(() => toggle?.click())
    act(() => list?.focus())
    expect(list?.hidden).toBe(false)

    // On a tablet a touch on the page takes the focus off the list: the focus moves to what was touched, or nowhere.
    act(() => list?.blur())
    expect(list?.hidden).toBe(true)
    expect(toggle?.textContent).toBe(before)
  })

  it('The threshold crossed both ways: the same home, the same session chosen, neither bar nor drawer, nothing launched', async () => {
    const page = await mountedPage({ oneColumn: true })
    await homeOf(page)
    const list = pickerList(page)
    const toggle = [...page.container.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.getAttribute('aria-controls') === list?.id)
    act(() => toggle?.click())
    act(() => [...(list?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])].find((o) => o.textContent?.includes("L'arrivée"))?.click())
    const text = page.container.textContent

    for (const oneColumn of [false, true]) {
      page.setOneColumn(oneColumn)
      expect(page.container.textContent).toBe(text)
      expect(buttonWith(page, DRAWER_LABELS.outline)).toBeUndefined()
      expect(buttonWith(page, DRAWER_LABELS.panel)).toBeUndefined()
      expect(page.container.querySelector('[data-scrim]')).toBeNull()
      expect(page.container.querySelector('nav')).toBeNull()
    }
  })
})
