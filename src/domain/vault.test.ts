import { describe, expect, it } from 'vitest'
import { buildVaultModel, chooseAdventure, defaultSession, isInScope, latestPreparedSession } from './vault'
import { inlineText } from './preparation'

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
    expect(buildVaultModel([file('Grimoire/R.md')])).toEqual({ adventure: null, sessions: [], sheets: [], ruleKeys: [], diagnostics: [] })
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

describe('sheets, rules and reports', () => {
  const model = buildVaultModel([
    file(`${A}/Aventure.md`),
    file(`${A}/Personnages/Zéphine.md`, '---\ntype: personnage\nrole: pnj\nresume: "  Aubergiste\n  du port "\n---'),
    file(`${A}/Personnages/Malandir.md`, '---\ntype: personnage\nrole: pj\n---'),
    file(`${A}/Lieux/Le Chat Pito.md`, '---\ntype: lieu\nresume: Auberge\n---'),
    file(`${A}/Factions/Guilde.md`, '---\ntype: faction\nresume: [pas, un, texte]\n---'),
    file(`${A}/Lieux/Zephine.md`, 'pas de propriétés'),
    file(`${A}/Séances/01 - a/Compte-rendu.md`, '---\ntype: compte-rendu\n---\n[[Zéphine]]\n> [!pnj] Brom\n> Docker.'),
    file('Grimoire/Sous/Bandits.md'),
    file('Aventures/Autre/Personnages/Hors portée.md'),
  ])

  it('reads each sheet: name, kind by role or folder, resume when it is a text', () => {
    expect(model.sheets.map(({ key, name, kind, summary }) => [key, name, kind, summary])).toEqual([
      ['guilde', 'Guilde', 'faction', undefined],
      ['le chat pito', 'Le Chat Pito', 'place', 'Auberge'],
      ['zephine', 'Zephine', 'place', undefined],
      ['malandir', 'Malandir', 'pc', undefined],
      ['zephine', 'Zéphine', 'npc', 'Aubergiste du port'],
    ])
  })

  it('reads the body of each sheet without its properties nor its # title, and statut/faction/lieu as text with links', () => {
    const [sheet] = buildVaultModel([
      file(`${A}/Aventure.md`),
      file(
        `${A}/Personnages/Brom.md`,
        '---\nrole: pnj\nstatut: [blessé, ivre]\nfaction: "[[Guilde]] et [[Docks|les docks]]"\nlieu:\n---\nAvant.\n# Brom\n## Passé\nDocker.',
      ),
    ]).sheets
    expect(sheet.blocks.map((b) => b.type)).toEqual(['paragraph', 'subheading', 'paragraph'])
    expect(sheet.meta.map((m) => [m.key, inlineText(m.value)])).toEqual([
      ['statut', 'blessé, ivre'],
      ['faction', 'Guilde et les docks'],
    ])
    expect(sheet.meta[1].value.filter((i) => i.type === 'wikiLink').map((l) => l.type === 'wikiLink' && l.target)).toEqual([
      'Guilde',
      'Docks',
    ])
  })

  it('keeps %% in a property: only the body of a sheet has comments', () => {
    const [sheet] = buildVaultModel([
      file(`${A}/Aventure.md`),
      file(`${A}/Personnages/Brom.md`, '---\nrole: pnj\nresume: 50%% de chances\nstatut: ivre\n---\n# Brom\nDocker %%caché%% bougon.'),
    ]).sheets
    expect(sheet.summary).toBe('50%% de chances')
    expect(sheet.meta.map((m) => inlineText(m.value))).toEqual(['ivre'])
    expect(sheet.blocks.map((b) => (b.type === 'paragraph' ? inlineText(b.children) : b.type))).toEqual(['Docker  bougon.'])
  })

  it('reports homonym sheets', () => {
    expect(model.diagnostics.map((d) => d.message)).toEqual([
      `Fiches homonymes : ${A}/Lieux/Zephine.md, ${A}/Personnages/Zéphine.md`,
    ])
  })

  it('keeps the rule keys of the grimoire and the links and pnj callouts of a report', () => {
    expect(model.ruleKeys).toEqual(['bandits'])
    expect(model.sessions[0].hasReport).toBe(true)
    expect(model.sessions[0].report?.links.map((l) => l.target)).toEqual(['Zéphine'])
    expect(model.sessions[0].report?.npcs.map((n) => n.name)).toEqual(['Brom'])
  })
})
