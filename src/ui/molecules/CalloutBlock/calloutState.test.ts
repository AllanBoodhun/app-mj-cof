import { describe, expect, it } from 'vitest'
import { calloutBadge, initialOpen, toggleOpen } from './calloutState'

describe('initialOpen', () => {
  it('opens read-aloud, encounters, rule and generic callouts by default', () => {
    for (const kind of ['lire', 'rencontres', 'regle', 'generique'] as const) expect(initialOpen(kind, null)).toBe(true)
  })

  it('folds npc, secret, stats and off-source callouts by default', () => {
    for (const kind of ['pnj', 'secret', 'stats', 'hors-source'] as const) expect(initialOpen(kind, null)).toBe(false)
  })

  it("lets Obsidian's - and + win over the default of the type", () => {
    expect(initialOpen('lire', true)).toBe(false)
    expect(initialOpen('pnj', false)).toBe(true)
    expect(initialOpen('generique', true)).toBe(false)
  })
})

describe('toggleOpen', () => {
  it('opens a closed callout and closes an open one', () => {
    expect(toggleOpen(false)).toBe(true)
    expect(toggleOpen(true)).toBe(false)
    expect(toggleOpen(toggleOpen(initialOpen('secret', null)))).toBe(false)
  })
})

describe('calloutBadge', () => {
  it('gives each known type its label and colour', () => {
    expect(calloutBadge('lire', 'lire')).toEqual({ label: 'À LIRE', tone: 'read-aloud' })
    expect(calloutBadge('secret', 'Secret')).toEqual({ label: 'SECRET MJ', tone: 'secret' })
    expect(calloutBadge('hors-source', 'hors-source')).toEqual({ label: 'HORS SOURCE', tone: 'off-source' })
    expect(calloutBadge('regle', 'Règle')).toEqual({ label: 'RÈGLE', tone: 'rule' })
  })

  it('shows the original type of a generic callout in a neutral badge', () => {
    expect(calloutBadge('generique', 'astuce')).toEqual({ label: 'ASTUCE', tone: 'neutral' })
  })
})
