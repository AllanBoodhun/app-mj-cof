import { describe, expect, it } from 'vitest'
import { buildVaultModel, chooseAdventure, defaultSession, isInScope, latestPreparedSession } from './vault'

const A = 'Aventures/La Crypte'
const file = (path: string, text = '') => ({ path, text })

describe('buildVaultModel', () => {
  it('lists the sessions of the adventure by integer NN, with their files', () => {
    const model = buildVaultModel([
      file(`${A}/Aventure.md`, '---\ntype: aventure\n---'),
      file(`${A}/Séances/10 - Dix/Préparation.md`, '# P\n## S'),
      file(`${A}/Séances/02 - Deux/Préparation.md`, '# Q'),
      file(`${A}/Séances/02 - Deux/Compte-rendu.md`, 'fin'),
      file(`${A}/Séances/03 - Trois/Journal.md`, ''),
      file('Grimoire/Règle.md', 'r'),
    ])
    expect(model.adventure).toBe('La Crypte')
    expect(model.diagnostics).toEqual([])
    expect(model.sessions.map((s) => [s.number, s.title, s.hasPreparation, s.hasReport])).toEqual([
      [2, 'Deux', true, true],
      [3, 'Trois', false, false],
      [10, 'Dix', true, false],
    ])
    expect(model.sessions[2].outline?.parts).toEqual([{ title: 'P', implicit: false, scenes: ['S'] }])
    expect(model.sessions[2].preparation?.preparation.parts[0].scenes[0].title).toBe('S')
  })

  it('reports an unnumbered session folder and ignores it', () => {
    const model = buildVaultModel([file(`${A}/Aventure.md`), file(`${A}/Séances/Brouillon/Préparation.md`, '# x')])
    expect(model.sessions).toEqual([])
    expect(model.diagnostics).toEqual([
      { message: 'Dossier de séance sans numéro (attendu : « NN - Titre »)', path: `${A}/Séances/Brouillon` },
    ])
  })

  it('has no adventure for a vault without Aventures/', () => {
    expect(buildVaultModel([file('Grimoire/R.md')])).toEqual({ adventure: null, sessions: [], diagnostics: [] })
  })

  it('opens the first adventure by alphabetical order, with a diagnostic', () => {
    const model = buildVaultModel([
      file('Aventures/Zèbre/Aventure.md'),
      file('Aventures/Zèbre/Séances/09 - z/Préparation.md', '# Z'),
      file('Aventures/Abysses/Aventure.md'),
      file('Aventures/Abysses/Séances/01 - a/Préparation.md', '# A'),
    ])
    expect(model.adventure).toBe('Abysses')
    expect(model.sessions.map((s) => s.number)).toEqual([1])
    expect(model.diagnostics[0].message).toContain('Plusieurs aventures')
  })
})

describe('session choice (sessions 04 and 05, 05 with a report)', () => {
  const model = buildVaultModel([
    file(`${A}/Aventure.md`),
    file(`${A}/Séances/04 - Quatre/Préparation.md`, '# 4'),
    file(`${A}/Séances/05 - Cinq/Préparation.md`, '# 5'),
    file(`${A}/Séances/05 - Cinq/Compte-rendu.md`, 'fini'),
  ])

  it('shows 05 on screen: the highest NN with a preparation', () => {
    expect(latestPreparedSession(model)?.number).toBe(5)
  })

  it('proposes 04 as default session (AD-10): the highest NN without a report', () => {
    expect(defaultSession(model)?.number).toBe(4)
  })

  it('finds nothing in an empty model', () => {
    const empty = buildVaultModel([])
    expect(defaultSession(empty)).toBeUndefined()
    expect(latestPreparedSession(empty)).toBeUndefined()
  })

  it('skips a newer session folder that has no preparation yet', () => {
    const withDraft = buildVaultModel([file(`${A}/Aventure.md`), file(`${A}/Séances/01 - a/Préparation.md`, '#'), file(`${A}/Séances/02 - b/Journal.md`)])
    expect(latestPreparedSession(withDraft)?.number).toBe(1)
  })
})

describe('chooseAdventure', () => {
  it('prefers folders that hold an Aventure.md', () => {
    expect(chooseAdventure([{ name: 'A', hasAdventureFile: false }, { name: 'B', hasAdventureFile: true }])).toEqual({
      adventure: 'B',
      diagnostics: [],
    })
  })

  it('falls back to any folder, with a diagnostic', () => {
    expect(chooseAdventure([{ name: 'A', hasAdventureFile: false }])).toEqual({
      adventure: 'A',
      diagnostics: [{ message: 'Aventure.md manquant', path: 'Aventures/A' }],
    })
    expect(chooseAdventure([])).toEqual({ adventure: null, diagnostics: [] })
  })
})

describe('isInScope', () => {
  it('keeps only Markdown under the open adventure and Grimoire/', () => {
    expect(isInScope(`${A}/Lieux/Combe.md`, 'La Crypte')).toBe(true)
    expect(isInScope('Grimoire/Règle.md', 'La Crypte')).toBe(true)
    expect(isInScope('Aventures/Autre/Aventure.md', 'La Crypte')).toBe(false)
    expect(isInScope('Sources/Livre.pdf', 'La Crypte')).toBe(false)
    expect(isInScope('Sources/Notes.md', 'La Crypte')).toBe(false)
    expect(isInScope('CLAUDE.md', 'La Crypte')).toBe(false)
    expect(isInScope(`${A}/Carte.png`, 'La Crypte')).toBe(false)
  })
})
