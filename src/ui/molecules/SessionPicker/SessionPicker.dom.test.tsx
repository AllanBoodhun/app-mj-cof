// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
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
