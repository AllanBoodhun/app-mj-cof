import { describe, expect, it } from 'vitest'
import { createMemoryLocalState } from '../adapters/memory/memoryLocalState'
import { TAB_SCREEN_KEY } from '../ports'
import { createTabScreen } from './tabScreen'

describe('createTabScreen (story 3.8)', () => {
  it('Onglet neuf: the home', () => {
    expect(createTabScreen(createMemoryLocalState()).screen()).toBe('home')
  })

  it('Rechargement en séance: a tab that showed the session shows it again', () => {
    const tab = createMemoryLocalState()
    createTabScreen(tab).showSession()
    expect(tab.get(TAB_SCREEN_KEY)).toBe('session')
    expect(createTabScreen(tab).screen()).toBe('session')
  })

  it('← Accueil: back to the home, kept for the next reload', () => {
    const tab = createMemoryLocalState()
    const screen = createTabScreen(tab)
    screen.showSession()
    screen.showHome()
    expect(createTabScreen(tab).screen()).toBe('home')
  })

  it('without the state of a tab, always the session screen, as before', () => {
    const screen = createTabScreen()
    screen.showHome()
    expect(screen.screen()).toBe('session')
  })

  it('an unknown value is the home', () => {
    const tab = createMemoryLocalState()
    tab.set(TAB_SCREEN_KEY, 'autre')
    expect(createTabScreen(tab).screen()).toBe('home')
  })
})
