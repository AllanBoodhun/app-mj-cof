// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { EntityCard, PlaceLinks } from '../../../domain/entities'
import { LINKED_NPCS_LABEL, PLACE_SESSIONS_LABEL } from '../../labels'
import { EntityLinksContext } from '../../entityLinks'
import { EntitySheetView } from './EntitySheetView'

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

let root: Root | null = null
afterEach(() => {
  if (root) act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const place = (npcs: PlaceLinks['npcs'], sessions: PlaceLinks['sessions']): EntityCard => ({
  key: 'chat pito',
  name: 'Chat Pito',
  kind: 'place',
  hasSheet: true,
  meta: [],
  blocks: [],
  sceneTitles: [],
  place: { npcs, sessions },
})

function mountCard(card: EntityCard) {
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const open = vi.fn<(key: string, opener: HTMLElement) => void>()
  act(() =>
    root?.render(
      <EntityLinksContext value={{ resolve: () => null, open }}>
        <EntitySheetView card={card} onClose={() => undefined} renderBlocks={() => null} />
      </EntityLinksContext>,
    ),
  )
  const section = (label: string) => container.querySelector<HTMLElement>(`section[aria-label="${label}"]`)
  return { container, open, section }
}

describe('EntitySheetView: the PNJ and sessions of a place (story 2.6)', () => {
  it('lists « PNJ liés » and « Séances »; a PNJ opens its card as a `[[…]]` link does', () => {
    const card = place(
      [
        { key: 'ongmar', name: 'Ongmar' },
        { key: 'zephine cordelache', name: 'Zéphine Cordelâche' },
      ],
      [
        { number: 5, title: 'Main tendue à Port Ulysse' },
        { number: 3, title: 'Le quai' },
      ],
    )
    const { open, section } = mountCard(card)
    const npcs = section(LINKED_NPCS_LABEL)
    expect([...(npcs?.querySelectorAll('li') ?? [])].map((li) => li.textContent)).toEqual(['Ongmar', 'Zéphine Cordelâche'])
    const sessions = section(PLACE_SESSIONS_LABEL)
    expect([...(sessions?.querySelectorAll('li') ?? [])].map((li) => li.textContent)).toEqual([
      'Séance 05 · Main tendue à Port Ulysse',
      'Séance 03 · Le quai',
    ])
    expect(sessions?.querySelector('button, a')).toBeNull()

    const button = [...(npcs?.querySelectorAll('button') ?? [])].find((b) => b.textContent === 'Zéphine Cordelâche')
    act(() => button?.click())
    expect(open).toHaveBeenCalledWith('zephine cordelache', button)
  })

  it('Lieu isolé: no section when both lists are empty; only the one that is not', () => {
    expect(mountCard(place([], [])).container.querySelector('section')).toBeNull()
    act(() => root?.unmount())
    root = null
    const { section } = mountCard(place([], [{ number: 2, title: 'La crypte' }]))
    expect(section(LINKED_NPCS_LABEL)).toBeNull()
    expect(section(PLACE_SESSIONS_LABEL)?.textContent).toContain('Séance 02 · La crypte')
  })
})
