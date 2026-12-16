// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { ADVENTURE_NEEDS_NETWORK } from '../../labels'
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
