// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { SessionCard } from '../../../app/session'
import type { EntityKind } from '../../../domain/entities'
import { EntityLinksContext } from '../../entityLinks'
import { BACK_TO_LIST_LABEL } from '../../labels'
import { SessionCardView } from './SessionCardView'

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

let root: Root | null = null
afterEach(() => {
  if (root) act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const group = (kind: EntityKind, ...names: string[]) => ({
  kind,
  entities: names.map((name) => ({ key: name.toLowerCase(), name, kind, sceneKeys: [], ...(name === 'Ernopold' ? { summary: 'Capitaine du port.' } : {}) })),
})
const card = (groups: SessionCard['groups']): SessionCard => ({ key: '\u0000session/05 - Main tendue', number: 5, title: 'Main tendue', groups })

function mountCard(sessionCard: SessionCard) {
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const open = vi.fn<(key: string, opener: HTMLElement) => void>()
  const close = vi.fn<() => void>()
  act(() =>
    root?.render(
      <EntityLinksContext value={{ resolve: () => null, open }}>
        <SessionCardView card={sessionCard} onClose={close} />
      </EntityLinksContext>,
    ),
  )
  const sections = () =>
    [...container.querySelectorAll('section')].map((section) => [
      section.querySelector('h3')?.textContent,
      [...section.querySelectorAll('li button')].map((button) => button.querySelector('span span')?.textContent),
    ])
  return { container, open, close, sections }
}

describe('SessionCardView (story 2.7)', () => {
  it('a header « Séance 05 · Titre », then each group with its title and names', () => {
    const view = mountCard(card([group('npc', 'Arthor Balmen', 'Ernopold'), group('place', 'Port Ulysse'), group('faction', 'Veilleurs gris'), group('mentioned', 'Rat géant')]))
    expect(view.container.querySelector('article h2')?.textContent).toBe('Séance 05 · Main tendue')
    expect(view.container.querySelector('article')?.getAttribute('aria-labelledby')).toBe(view.container.querySelector('h2')?.id)
    expect(view.sections()).toEqual([
      ['PNJ', ['Arthor Balmen', 'Ernopold']],
      ['Lieux', ['Port Ulysse']],
      ['Factions', ['Veilleurs gris']],
      ['Aussi cités', ['Rat géant']],
    ])
    expect(view.container.textContent).toContain('Capitaine du port.')
  })

  it('a name opens its card as a `[[…]]` link does, its row as opener; « ← » closes', () => {
    const view = mountCard(card([group('npc', 'Arthor Balmen', 'Ernopold')]))
    const ernopold = [...view.container.querySelectorAll<HTMLElement>('li button')].find((button) => button.textContent?.includes('Ernopold'))
    act(() => ernopold?.click())
    expect(view.open).toHaveBeenCalledWith('ernopold', ernopold)
    act(() => view.container.querySelector<HTMLElement>(`[aria-label="${BACK_TO_LIST_LABEL}"]`)?.click())
    expect(view.close).toHaveBeenCalledOnce()
  })

  it('Vide: the header alone', () => {
    const view = mountCard(card([]))
    expect(view.container.querySelector('h2')?.textContent).toBe('Séance 05 · Main tendue')
    expect(view.sections()).toEqual([])
  })
})
