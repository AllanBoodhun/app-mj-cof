// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { NameHit } from '../../../app/session'
import { NO_SEARCH_RESULT, SEARCH_LABEL } from '../../labels'
import { SearchBar } from './SearchBar'
import { searchKeyAction } from './searchKeys'

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

let root: Root | null = null
afterEach(() => {
  if (root) act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const HITS: NameHit[] = [
  { key: 'grimm forgeval', name: 'Grimm Forgeval', kind: 'npc' },
  { key: 'grisaille', name: 'Grisaille', kind: 'place' },
  { key: 'val-morne', name: 'Val-Morne', kind: 'mentioned' },
]
/** A stand-in for the application's search: names with a word starting with the query. */
const fakeSearch = (query: string) => {
  const q = query.trim().toLowerCase()
  return q ? HITS.filter((hit) => hit.name.toLowerCase().split(/[\s-]+/).some((word) => word.startsWith(q))) : []
}

function mountBar() {
  const outside = document.createElement('button')
  outside.textContent = 'dehors'
  document.body.append(outside)
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const onChoose = vi.fn<(key: string) => void>()
  const onClose = vi.fn<() => void>()
  const render = (search: (query: string) => NameHit[]) =>
    act(() => root?.render(<SearchBar search={search} onChoose={onChoose} onClose={onClose} />))
  render(fakeSearch)
  const input = container.querySelector('input')
  if (!input) throw new Error('no search field')
  const type = (value: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  const press = (key: string) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    act(() => void input.dispatchEvent(event))
    return event
  }
  const options = () => [...container.querySelectorAll<HTMLElement>('[role="option"]')]
  const activeOption = () => {
    const id = input.getAttribute('aria-activedescendant')
    return id ? (document.getElementById(id)?.textContent ?? null) : null
  }
  const message = () => container.querySelector('[role="status"]')?.textContent ?? null
  return { container, input, outside, onChoose, onClose, render, type, press, options, activeOption, message }
}

describe('SearchBar (story 2.4)', () => {
  it('is a modal dialog with the focus in its field', () => {
    const bar = mountBar()
    const dialog = bar.container.querySelector('[role="dialog"]')
    expect(dialog?.getAttribute('aria-modal')).toBe('true')
    expect(dialog?.getAttribute('aria-label')).toBe(SEARCH_LABEL)
    expect(bar.input.getAttribute('role')).toBe('combobox')
    expect(document.activeElement).toBe(bar.input)
  })

  it('Saisie vide ou espaces: no list, no message', () => {
    const bar = mountBar()
    expect(bar.options()).toHaveLength(0)
    expect(bar.message()).toBeNull()
    bar.type('  ')
    expect(bar.options()).toHaveLength(0)
    expect(bar.message()).toBeNull()
    expect(bar.input.getAttribute('aria-expanded')).toBe('false')
  })

  it('shows each result with its name and kind, the first one active', () => {
    const bar = mountBar()
    bar.type('gri')
    expect(bar.options().map((option) => option.textContent)).toEqual(['GGrimm ForgevalPNJ', 'GGrisailleLieu'])
    expect(bar.activeOption()).toContain('Grimm Forgeval')
    expect(bar.input.getAttribute('aria-expanded')).toBe('true')
    bar.type('val')
    expect(bar.options().map((option) => option.textContent)).toEqual(['VVal-MorneCité'])
  })

  it('arrows, Home and End move; Enter chooses the active result', () => {
    const bar = mountBar()
    bar.type('gri')
    expect(bar.press('ArrowDown').defaultPrevented).toBe(true)
    expect(bar.activeOption()).toContain('Grisaille')
    bar.press('ArrowDown')
    expect(bar.activeOption()).toContain('Grisaille')
    bar.press('Home')
    expect(bar.activeOption()).toContain('Grimm')
    bar.press('End')
    expect(bar.activeOption()).toContain('Grisaille')
    bar.press('ArrowUp')
    expect(bar.activeOption()).toContain('Grimm')
    bar.press('Enter')
    expect(bar.onChoose).toHaveBeenCalledWith('grimm forgeval')
  })

  it('a new search (a refresh) makes the first result active again', () => {
    const bar = mountBar()
    bar.type('gri')
    bar.press('ArrowDown')
    expect(bar.activeOption()).toContain('Grisaille')
    bar.render((query) => fakeSearch(query).reverse())
    expect(bar.activeOption()).toContain('Grisaille')
    expect(bar.options()[0]?.getAttribute('aria-selected')).toBe('true')
    bar.press('Enter')
    expect(bar.onChoose).toHaveBeenCalledWith('grisaille')
  })

  it('a click on a result chooses it, and keeps the focus in the field until then', () => {
    const bar = mountBar()
    bar.type('gri')
    const second = bar.options()[1]
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    act(() => void second?.dispatchEvent(down))
    expect(down.defaultPrevented).toBe(true)
    expect(bar.onClose).not.toHaveBeenCalled()
    act(() => second?.click())
    expect(bar.onChoose).toHaveBeenCalledWith('grisaille')
  })

  it('Aucun nom: the message of the game, the text typed stays', () => {
    const bar = mountBar()
    bar.type('xyzzy')
    expect(bar.message()).toBe(NO_SEARCH_RESULT)
    expect(bar.input.value).toBe('xyzzy')
    expect(bar.options()).toHaveLength(0)
    expect(bar.press('Enter').defaultPrevented).toBe(false)
    expect(bar.onChoose).not.toHaveBeenCalled()
  })

  it('Escape closes and goes no further: the card open in the panel stays', () => {
    const bar = mountBar()
    const heard = vi.fn()
    document.addEventListener('keydown', heard)
    const escape = bar.press('Escape')
    document.removeEventListener('keydown', heard)
    expect(escape.defaultPrevented).toBe(true)
    expect(bar.onClose).toHaveBeenCalledTimes(1)
    expect(heard).not.toHaveBeenCalled()
  })

  it('Tab keeps the focus in the field', () => {
    const bar = mountBar()
    expect(bar.press('Tab').defaultPrevented).toBe(true)
    expect(bar.onClose).not.toHaveBeenCalled()
  })

  it('a click outside the bar closes it', () => {
    const bar = mountBar()
    act(() => void bar.input.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    expect(bar.onClose).not.toHaveBeenCalled()
    act(() => void bar.outside.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    expect(bar.onClose).toHaveBeenCalledTimes(1)
  })
})

describe('searchKeyAction', () => {
  it('without results, only Escape and Tab act', () => {
    expect(searchKeyAction('ArrowDown', -1, 0)).toEqual({ type: 'none' })
    expect(searchKeyAction('Enter', -1, 0)).toEqual({ type: 'none' })
    expect(searchKeyAction('Escape', -1, 0)).toEqual({ type: 'close' })
    expect(searchKeyAction('Tab', -1, 0)).toEqual({ type: 'stay' })
  })

  it('moves within the results and chooses the active one', () => {
    expect(searchKeyAction('ArrowDown', 2, 3)).toEqual({ type: 'move', index: 2 })
    expect(searchKeyAction('ArrowUp', 0, 3)).toEqual({ type: 'move', index: 0 })
    expect(searchKeyAction('End', 0, 3)).toEqual({ type: 'move', index: 2 })
    expect(searchKeyAction('Home', 2, 3)).toEqual({ type: 'move', index: 0 })
    expect(searchKeyAction('Enter', 1, 3)).toEqual({ type: 'choose', index: 1 })
    expect(searchKeyAction('a', 1, 3)).toEqual({ type: 'none' })
  })
})
