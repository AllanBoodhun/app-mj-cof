// @vitest-environment happy-dom
import { act, createRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { NoteCard } from '../../../app/session'
import { BACK_TO_LIST_LABEL, HOUSE_RULE_LABEL } from '../../labels'
import { NoteCardView } from './NoteCardView'

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

let root: Root | null = null
afterEach(() => {
  if (root) act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const card = (houseRule?: boolean): NoteCard => ({
  key: '\u0000note/02 - La crypte/nk3fc77',
  number: 2,
  title: 'La crypte',
  time: '21:58',
  scene: 'La salle du gardien',
  text: 'Le groupe fuit et barricade la porte.',
  ...(houseRule ? { houseRule } : {}),
})

function mountCard(note: NoteCard) {
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const close = vi.fn<() => void>()
  const backRef = createRef<HTMLButtonElement>()
  act(() => root?.render(<NoteCardView card={note} onClose={close} backRef={backRef} />))
  return { container, close, backRef }
}

describe('NoteCardView (story 3.7)', () => {
  it('shows « ← », « Séance 02 · La crypte », the time and scene, then the full text', () => {
    const { container, close, backRef } = mountCard(card())
    const article = container.querySelector('article')
    const title = article?.querySelector('h2')
    expect(article?.getAttribute('aria-labelledby')).toBe(title?.id)
    expect(title?.textContent).toBe('Séance 02 · La crypte')
    expect(title?.nextElementSibling?.textContent).toBe('21:58 · La salle du gardien')
    expect(title?.parentElement?.textContent).not.toContain(HOUSE_RULE_LABEL)
    expect(article?.lastElementChild?.textContent).toBe('Le groupe fuit et barricade la porte.')
    expect(backRef.current?.getAttribute('aria-label')).toBe(BACK_TO_LIST_LABEL)
    act(() => backRef.current?.click())
    expect(close).toHaveBeenCalledOnce()
  })

  it('a marked note reads « Règle maison » under its time and scene', () => {
    const { container } = mountCard(card(true))
    expect(container.querySelector('h2')?.nextElementSibling?.nextElementSibling?.textContent).toBe(HOUSE_RULE_LABEL)
  })

  it('nothing is a link or a button but « ← »', () => {
    const { container, backRef } = mountCard(card(true))
    expect(container.querySelectorAll('a')).toHaveLength(0)
    expect([...container.querySelectorAll('button, [role="button"], [tabindex]')]).toEqual([backRef.current])
  })
})
