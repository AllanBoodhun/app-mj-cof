// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { PLAYED_SESSION_TAG, PROPOSED_SESSION_TAG, SESSION_PICKER_LABEL } from '../../labels'
import { SessionPicker, type SessionPickerOption } from './SessionPicker'

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

let root: Root | null = null
afterEach(() => {
  if (root) act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const option = (number: number): SessionPickerOption => ({ number, title: `S${number}`, hasReport: false, proposed: false })

/** The picker on session 05, its list open, with `onChoose` spied. */
function openPicker(sessions: readonly SessionPickerOption[]) {
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const onChoose = vi.fn<(number: number) => void>()
  const render = (next: readonly SessionPickerOption[]) =>
    act(() => root?.render(<SessionPicker number={5} title="S5" sessions={next} onChoose={onChoose} />))
  render(sessions)
  const button = container.querySelector('button')
  const list = container.querySelector('ul')
  if (!button || !list) throw new Error('no picker')
  act(() => button.click())
  expect(list.hidden).toBe(false)
  const press = (key: string) => act(() => void list.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })))
  /** Text of the active option, or null when none is. */
  const activeOption = () => {
    const id = list.getAttribute('aria-activedescendant')
    return id ? (document.getElementById(id)?.textContent ?? null) : null
  }
  return { list, onChoose, render, press, activeOption }
}

describe('SessionPicker: the active option is kept by its session, not its rank', () => {
  it('Séance ajoutée: 06 arrives above the active 04; 04 stays active and Enter opens it', () => {
    const picker = openPicker([option(5), option(4)])
    picker.press('ArrowDown')
    expect(picker.activeOption()).toBe('Séance 04 · S4')

    picker.render([option(6), option(5), option(4)])
    expect(picker.activeOption()).toBe('Séance 04 · S4')

    picker.press('Enter')
    expect(picker.onChoose).toHaveBeenCalledExactlyOnceWith(4)
  })

  it('Séance ajoutée: the session shown stays active when 06 arrives above it', () => {
    const picker = openPicker([option(5), option(4)])
    expect(picker.activeOption()).toBe('Séance 05 · S5')

    picker.render([option(6), option(5), option(4)])
    expect(picker.activeOption()).toBe('Séance 05 · S5')
    picker.press('Enter')
    // 05 is the session shown: choosing it changes nothing.
    expect(picker.onChoose).not.toHaveBeenCalled()
    expect(picker.list.hidden).toBe(true)
  })

  it('Séance active retirée: no option is active, Enter closes without choosing, the arrows start at the first', () => {
    const picker = openPicker([option(5), option(4), option(3)])
    picker.press('ArrowDown')
    expect(picker.activeOption()).toBe('Séance 04 · S4')

    picker.render([option(5), option(3)])
    expect(picker.activeOption()).toBeNull()
    expect(picker.list.hasAttribute('aria-activedescendant')).toBe(false)

    picker.press('ArrowDown')
    expect(picker.activeOption()).toBe('Séance 05 · S5')

    // The session shown leaves too: Enter then closes the list, and chooses nothing.
    picker.render([option(3)])
    expect(picker.activeOption()).toBeNull()
    picker.press('Enter')
    expect(picker.list.hidden).toBe(true)
    expect(picker.onChoose).not.toHaveBeenCalled()
  })
})

/** The picker on session 05 among 06, 05 and 04, closed, with an outside button to move the focus to. */
function mountPicker() {
  const container = document.createElement('div')
  const outside = document.createElement('button')
  document.body.append(container, outside)
  root = createRoot(container)
  const onChoose = vi.fn<(number: number) => void>()
  const sessions = [
    { number: 6, title: 'S6', hasReport: false, proposed: true },
    { number: 5, title: 'S5', hasReport: true, proposed: false },
    option(4),
  ]
  act(() => root?.render(<SessionPicker number={5} title="S5" sessions={sessions} onChoose={onChoose} />))
  const button = container.querySelector('button') as HTMLButtonElement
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
  return { container, outside, button, list, onChoose, press, options, activeOption }
}

describe('SessionPicker: characterization of the listbox (story 3.11)', () => {
  it('a click opens the list on the session shown and moves the focus to it; a second click closes it', () => {
    const p = mountPicker()
    expect(p.button.getAttribute('aria-haspopup')).toBe('listbox')
    expect(p.button.getAttribute('aria-controls')).toBe(p.list.id)
    expect(p.list.getAttribute('aria-label')).toBe(SESSION_PICKER_LABEL)
    expect(p.list.hasAttribute('aria-activedescendant')).toBe(false)
    act(() => p.button.click())
    expect(p.list.hidden).toBe(false)
    expect(p.button.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(p.list)
    expect(p.activeOption()).toBe('Séance 05 · S5jouée')
    act(() => p.button.click())
    expect(p.list.hidden).toBe(true)
    expect(p.button.getAttribute('aria-expanded')).toBe('false')
  })

  it('ArrowDown and ArrowUp on the button open the list on the session shown', () => {
    for (const key of ['ArrowDown', 'ArrowUp']) {
      const p = mountPicker()
      const event = p.press(p.button, key)
      expect(event.defaultPrevented).toBe(true)
      expect(p.list.hidden).toBe(false)
      expect(p.activeOption()).toBe('Séance 05 · S5jouée')
      act(() => root?.unmount())
      root = null
      document.body.innerHTML = ''
    }
  })

  it('other keys on the button do not open the list', () => {
    const p = mountPicker()
    p.press(p.button, 'Home')
    expect(p.list.hidden).toBe(true)
  })

  it('ArrowUp, ArrowDown, Home and End move the active option, bounded, without choosing', () => {
    const p = mountPicker()
    act(() => p.button.click())
    expect(p.press(p.list, 'ArrowUp').defaultPrevented).toBe(true)
    expect(p.activeOption()).toBe('Séance 06 · S6proposée')
    p.press(p.list, 'ArrowUp')
    expect(p.activeOption()).toBe('Séance 06 · S6proposée')
    p.press(p.list, 'End')
    expect(p.activeOption()).toBe('Séance 04 · S4')
    p.press(p.list, 'ArrowDown')
    expect(p.activeOption()).toBe('Séance 04 · S4')
    p.press(p.list, 'Home')
    expect(p.activeOption()).toBe('Séance 06 · S6proposée')
    p.press(p.list, 'ArrowDown')
    expect(p.activeOption()).toBe('Séance 05 · S5jouée')
    expect(p.onChoose).not.toHaveBeenCalled()
    expect(p.list.hidden).toBe(false)
  })

  it('Enter and Space choose the active session, close the list and give the focus back to the button', () => {
    for (const key of ['Enter', ' ']) {
      const p = mountPicker()
      act(() => p.button.click())
      p.press(p.list, 'End')
      expect(p.press(p.list, key).defaultPrevented).toBe(true)
      expect(p.onChoose).toHaveBeenCalledExactlyOnceWith(4)
      expect(p.list.hidden).toBe(true)
      expect(document.activeElement).toBe(p.button)
      act(() => root?.unmount())
      root = null
      document.body.innerHTML = ''
    }
  })

  it('a click on an option chooses it; the mouse over an option makes it active', () => {
    const p = mountPicker()
    act(() => p.button.click())
    act(() => void p.options()[0].dispatchEvent(new MouseEvent('mousemove', { bubbles: true })))
    expect(p.activeOption()).toBe('Séance 06 · S6proposée')
    act(() => p.options()[2].click())
    expect(p.onChoose).toHaveBeenCalledExactlyOnceWith(4)
    expect(p.list.hidden).toBe(true)
  })

  it('Escape closes without choosing, does not propagate and gives the focus back to the button', () => {
    const p = mountPicker()
    const keys: string[] = []
    const listener = (event: KeyboardEvent) => void keys.push(event.key)
    document.addEventListener('keydown', listener)
    act(() => p.button.click())
    p.press(p.list, 'ArrowDown')
    const event = p.press(p.list, 'Escape')
    document.removeEventListener('keydown', listener)
    expect(event.defaultPrevented).toBe(true)
    expect(keys).toEqual(['ArrowDown'])
    expect(p.list.hidden).toBe(true)
    expect(p.onChoose).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(p.button)
  })

  it('Tab closes without choosing, without preventing the default nor giving the focus back', () => {
    const p = mountPicker()
    act(() => p.button.click())
    const event = p.press(p.list, 'Tab')
    expect(event.defaultPrevented).toBe(false)
    expect(p.list.hidden).toBe(true)
    expect(p.onChoose).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(p.list)
  })

  it('the focus leaving the picker closes the list without choosing nor giving the focus back', () => {
    const p = mountPicker()
    act(() => p.button.click())
    act(() => p.outside.focus())
    expect(p.list.hidden).toBe(true)
    expect(p.onChoose).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(p.outside)
  })

  it('the focus moving inside the picker keeps the list open', () => {
    const p = mountPicker()
    act(() => p.button.click())
    act(() => p.button.focus())
    expect(p.list.hidden).toBe(false)
  })

  it('aria-activedescendant names the active option; aria-selected marks the session shown; the tags label the options', () => {
    const p = mountPicker()
    act(() => p.button.click())
    const ids = p.options().map((o) => o.id)
    expect(new Set(ids).size).toBe(3)
    expect(p.list.getAttribute('aria-activedescendant')).toBe(ids[1])
    p.press(p.list, 'ArrowDown')
    expect(p.list.getAttribute('aria-activedescendant')).toBe(ids[2])
    expect(p.options().map((o) => o.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false'])
    expect(p.options().map((o) => o.textContent)).toEqual([
      `Séance 06 · S6${PROPOSED_SESSION_TAG}`,
      `Séance 05 · S5${PLAYED_SESSION_TAG}`,
      'Séance 04 · S4',
    ])
    expect(p.button.textContent).toBe('Séance 05 · S5▾')
  })
})
