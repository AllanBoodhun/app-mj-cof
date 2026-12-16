// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { ADVENTURE_MENU_LABEL, ADVENTURE_NEEDS_NETWORK, OPEN_ADVENTURE_TAG } from '../../labels'
import { AdventureMenu } from './AdventureMenu'

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

let root: Root | null = null
afterEach(() => {
  if (root) act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const ADVENTURES = ['Abysses', 'Le Puits Oublié', 'Zénith']

/** The menu on « Le Puits Oublié », with `onChoose` spied. */
function menu(disabledNote: string | null = null) {
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const onChoose = vi.fn<(name: string) => void>()
  act(() =>
    root?.render(
      <AdventureMenu adventure="Le Puits Oublié" adventures={ADVENTURES} onChoose={onChoose} disabledNote={disabledNote} headingId="titre" />,
    ),
  )
  const button = container.querySelector('h2 button') as HTMLButtonElement
  const list = container.querySelector('ul') as HTMLUListElement
  const press = (target: HTMLElement, key: string) =>
    act(() => void target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })))
  const options = () => [...list.querySelectorAll<HTMLElement>('[role="option"]')]
  const activeOption = () => document.getElementById(list.getAttribute('aria-activedescendant') ?? '')?.textContent ?? null
  return { container, button, list, onChoose, press, options, activeOption }
}

describe('AdventureMenu (story 3.10)', () => {
  it('a button « Nom ▾ » in the heading, the list closed at first', () => {
    const m = menu()
    expect(m.container.querySelector('h2')?.id).toBe('titre')
    expect(m.button.textContent).toBe('Le Puits Oublié▾')
    expect(m.button.getAttribute('aria-expanded')).toBe('false')
    expect(m.list.hidden).toBe(true)
  })

  it('lists the adventures in order, the open one marked and selected', () => {
    const m = menu()
    act(() => m.button.click())
    expect(m.list.hidden).toBe(false)
    expect(m.options().map((o) => o.textContent)).toEqual(['Abysses', 'Le Puits Oubliéouverte', 'Zénith'])
    expect(m.options().map((o) => o.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false'])
  })

  it('a click on another adventure chooses it and closes the list; the open one changes nothing', () => {
    const m = menu()
    act(() => m.button.click())
    act(() => m.options()[1].click())
    expect(m.onChoose).not.toHaveBeenCalled()
    expect(m.list.hidden).toBe(true)
    act(() => m.button.click())
    act(() => m.options()[2].click())
    expect(m.onChoose).toHaveBeenCalledExactlyOnceWith('Zénith')
  })

  it('keyboard: the arrows open and move from the open one, Enter chooses, Escape closes without choosing', () => {
    const m = menu()
    m.press(m.button, 'ArrowDown')
    expect(m.list.hidden).toBe(false)
    expect(m.activeOption()).toBe('Le Puits Oubliéouverte')
    m.press(m.list, 'ArrowUp')
    expect(m.activeOption()).toBe('Abysses')
    m.press(m.list, 'Escape')
    expect(m.list.hidden).toBe(true)
    expect(m.onChoose).not.toHaveBeenCalled()

    m.press(m.button, 'ArrowDown')
    m.press(m.list, 'End')
    m.press(m.list, 'Enter')
    expect(m.onChoose).toHaveBeenCalledExactlyOnceWith('Zénith')
  })

  it('Hors ligne: the adventures are inactive, the list says the change needs the network', () => {
    const m = menu(ADVENTURE_NEEDS_NETWORK)
    act(() => m.button.click())
    expect(m.container.textContent).toContain(ADVENTURE_NEEDS_NETWORK)
    expect(m.options().every((o) => o.getAttribute('aria-disabled') === 'true')).toBe(true)
    act(() => m.options()[0].click())
    m.press(m.list, 'Enter')
    expect(m.onChoose).not.toHaveBeenCalled()
    m.press(m.list, 'Escape')
    expect(m.list.hidden).toBe(true)
  })
})

/** The menu on « Le Puits Oublié », closed, with an outside button to move the focus to. */
function mountMenu({ disabledNote = null, busy }: { disabledNote?: string | null; busy?: boolean } = {}) {
  const container = document.createElement('div')
  const outside = document.createElement('button')
  document.body.append(container, outside)
  root = createRoot(container)
  const onChoose = vi.fn<(name: string) => void>()
  act(() =>
    root?.render(
      <AdventureMenu
        adventure="Le Puits Oublié"
        adventures={ADVENTURES}
        onChoose={onChoose}
        disabledNote={disabledNote}
        busy={busy}
        headingId="titre"
        headingClassName="classe"
      />,
    ),
  )
  const button = container.querySelector('h2 button') as HTMLButtonElement
  const list = container.querySelector('ul') as HTMLUListElement
  const press = (target: HTMLElement, key: string) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    act(() => void target.dispatchEvent(event))
    return event
  }
  const options = () => [...list.querySelectorAll<HTMLElement>('[role="option"]')]
  const activeOption = () => {
    const id = list.getAttribute('aria-activedescendant')
    return id ? (document.getElementById(id)?.textContent ?? null) : null
  }
  const reset = () => {
    act(() => root?.unmount())
    root = null
    document.body.innerHTML = ''
  }
  return { container, outside, button, list, onChoose, press, options, activeOption, reset }
}

describe('AdventureMenu: characterization of the listbox (story 3.11)', () => {
  it('the heading holds the button; a click opens the list on the open adventure and focuses it; a second click closes it', () => {
    const m = mountMenu()
    const heading = m.container.querySelector('h2')
    expect(heading?.className).toBe('classe')
    expect(m.button.getAttribute('aria-haspopup')).toBe('listbox')
    expect(m.button.getAttribute('aria-controls')).toBe(m.list.id)
    expect(m.list.getAttribute('aria-label')).toBe(ADVENTURE_MENU_LABEL)
    expect(m.list.hasAttribute('aria-activedescendant')).toBe(false)
    expect(m.list.hasAttribute('aria-disabled')).toBe(false)
    expect(m.list.hasAttribute('aria-describedby')).toBe(false)
    expect(m.container.querySelector('[role="status"]')).toBeNull()
    act(() => m.button.click())
    expect(m.list.hidden).toBe(false)
    expect(m.button.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(m.list)
    expect(m.activeOption()).toBe(`Le Puits Oublié${OPEN_ADVENTURE_TAG}`)
    act(() => m.button.click())
    expect(m.list.hidden).toBe(true)
    expect(m.button.getAttribute('aria-expanded')).toBe('false')
  })

  it('ArrowDown and ArrowUp on the button open the list on the open adventure; other keys do not', () => {
    for (const key of ['ArrowDown', 'ArrowUp']) {
      const m = mountMenu()
      expect(m.press(m.button, key).defaultPrevented).toBe(true)
      expect(m.list.hidden).toBe(false)
      expect(m.activeOption()).toBe(`Le Puits Oublié${OPEN_ADVENTURE_TAG}`)
      m.reset()
    }
    const m = mountMenu()
    m.press(m.button, 'Enter')
    expect(m.list.hidden).toBe(true)
  })

  it('ArrowUp, ArrowDown, Home and End move the active option, bounded, without choosing', () => {
    const m = mountMenu()
    act(() => m.button.click())
    expect(m.press(m.list, 'ArrowDown').defaultPrevented).toBe(true)
    expect(m.activeOption()).toBe('Zénith')
    m.press(m.list, 'ArrowDown')
    expect(m.activeOption()).toBe('Zénith')
    m.press(m.list, 'Home')
    expect(m.activeOption()).toBe('Abysses')
    m.press(m.list, 'ArrowUp')
    expect(m.activeOption()).toBe('Abysses')
    m.press(m.list, 'End')
    expect(m.activeOption()).toBe('Zénith')
    expect(m.onChoose).not.toHaveBeenCalled()
    expect(m.list.hidden).toBe(false)
  })

  it('reopening starts again on the open adventure', () => {
    const m = mountMenu()
    act(() => m.button.click())
    m.press(m.list, 'Home')
    act(() => m.button.click())
    act(() => m.button.click())
    expect(m.activeOption()).toBe(`Le Puits Oublié${OPEN_ADVENTURE_TAG}`)
  })

  it('Enter and Space choose the active adventure, close the list and give the focus back to the button', () => {
    for (const key of ['Enter', ' ']) {
      const m = mountMenu()
      act(() => m.button.click())
      m.press(m.list, 'Home')
      expect(m.press(m.list, key).defaultPrevented).toBe(true)
      expect(m.onChoose).toHaveBeenCalledExactlyOnceWith('Abysses')
      expect(m.list.hidden).toBe(true)
      expect(document.activeElement).toBe(m.button)
      m.reset()
    }
  })

  it('the mouse over an option makes it active', () => {
    const m = mountMenu()
    act(() => m.button.click())
    act(() => void m.options()[2].dispatchEvent(new MouseEvent('mousemove', { bubbles: true })))
    expect(m.activeOption()).toBe('Zénith')
  })

  it('Escape closes without choosing, does not propagate and gives the focus back to the button', () => {
    const m = mountMenu()
    const keys: string[] = []
    const listener = (event: KeyboardEvent) => void keys.push(event.key)
    document.addEventListener('keydown', listener)
    act(() => m.button.click())
    m.press(m.list, 'ArrowDown')
    const event = m.press(m.list, 'Escape')
    document.removeEventListener('keydown', listener)
    expect(event.defaultPrevented).toBe(true)
    expect(keys).toEqual(['ArrowDown'])
    expect(m.list.hidden).toBe(true)
    expect(m.onChoose).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(m.button)
  })

  it('Tab closes without choosing, without preventing the default nor giving the focus back', () => {
    const m = mountMenu()
    act(() => m.button.click())
    expect(m.press(m.list, 'Tab').defaultPrevented).toBe(false)
    expect(m.list.hidden).toBe(true)
    expect(m.onChoose).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(m.list)
  })

  it('the focus leaving the menu closes the list without choosing nor giving the focus back; inside, it stays open', () => {
    const m = mountMenu()
    act(() => m.button.click())
    act(() => m.button.focus())
    expect(m.list.hidden).toBe(false)
    act(() => m.outside.focus())
    expect(m.list.hidden).toBe(true)
    expect(m.onChoose).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(m.outside)
  })

  it('aria-activedescendant names the active option, aria-selected and the tag mark the open adventure', () => {
    const m = mountMenu()
    act(() => m.button.click())
    const ids = m.options().map((o) => o.id)
    expect(new Set(ids).size).toBe(3)
    expect(m.list.getAttribute('aria-activedescendant')).toBe(ids[1])
    m.press(m.list, 'ArrowUp')
    expect(m.list.getAttribute('aria-activedescendant')).toBe(ids[0])
    expect(m.options().map((o) => o.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false'])
    expect(m.options().map((o) => o.textContent)).toEqual(['Abysses', `Le Puits Oublié${OPEN_ADVENTURE_TAG}`, 'Zénith'])
    expect(m.options().some((o) => o.hasAttribute('aria-disabled'))).toBe(false)
  })

  it('inactive with a note: the list opens and moves, the note is shown and describes it, nothing chooses, the list stays open', () => {
    const m = mountMenu({ disabledNote: ADVENTURE_NEEDS_NETWORK })
    const note = m.container.querySelector<HTMLElement>('[role="status"]')
    expect(note?.textContent).toBe(ADVENTURE_NEEDS_NETWORK)
    expect(note?.hidden).toBe(true)
    act(() => m.button.click())
    expect(note?.hidden).toBe(false)
    expect(m.list.getAttribute('aria-describedby')).toBe(note?.id)
    expect(m.list.getAttribute('aria-disabled')).toBe('true')
    expect(m.options().every((o) => o.getAttribute('aria-disabled') === 'true')).toBe(true)
    m.press(m.list, 'Home')
    expect(m.activeOption()).toBe('Abysses')
    expect(m.press(m.list, 'Enter').defaultPrevented).toBe(true)
    m.press(m.list, ' ')
    act(() => m.options()[2].click())
    expect(m.onChoose).not.toHaveBeenCalled()
    expect(m.list.hidden).toBe(false)
    expect(document.activeElement).toBe(m.list)
    m.press(m.list, 'Escape')
    expect(m.list.hidden).toBe(true)
    expect(note?.hidden).toBe(true)
    expect(document.activeElement).toBe(m.button)
  })

  it('busy: inactive without a note', () => {
    const m = mountMenu({ busy: true })
    act(() => m.button.click())
    expect(m.container.querySelector('[role="status"]')).toBeNull()
    expect(m.list.hasAttribute('aria-describedby')).toBe(false)
    expect(m.list.getAttribute('aria-disabled')).toBe('true')
    expect(m.options().every((o) => o.getAttribute('aria-disabled') === 'true')).toBe(true)
    m.press(m.list, 'End')
    m.press(m.list, 'Enter')
    act(() => m.options()[0].click())
    expect(m.onChoose).not.toHaveBeenCalled()
    expect(m.list.hidden).toBe(false)
  })
})
