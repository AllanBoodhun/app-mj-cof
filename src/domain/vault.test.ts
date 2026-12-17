import { describe, expect, it } from 'vitest'
import { buildVaultModel, chooseAdventure, isInScope, proposedSession } from './vault'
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
    expect(buildVaultModel([file('Grimoire/R.md')])).toEqual({ adventure: null, sessions: [], sheets: [], ruleKeys: [], rules: [], diagnostics: [] })
  })

  it('opens the first adventure by alphabetical order, without diagnostic (story 3.10)', () => {
    const model = buildVaultModel([
      file('Aventures/Zèbre/Aventure.md'),
      file('Aventures/Zèbre/Séances/09 - z/Préparation.md', '# Z'),
      file('Aventures/Abysses/Aventure.md'),
      file('Aventures/Abysses/Séances/01 - a/Préparation.md', '# A'),
    ])
    expect(model.adventure).toBe('Abysses')
    expect(model.sessions.map((s) => s.number)).toEqual([1])
    expect(model.diagnostics).toEqual([])
  })
})

describe('proposedSession (AD-10)', () => {
  /** A vault whose sessions have a preparation (P) and/or a report (R), e.g. `[1, 'PR']`. */
  const vaultOf = (...sessions: [number, string][]) =>
    buildVaultModel([
      file(`${A}/Aventure.md`),
      ...sessions.flatMap(([n, files]) => [
        ...(files.includes('P') ? [file(`${A}/Séances/${String(n).padStart(2, '0')} - S${n}/Préparation.md`, `# ${n}`)] : []),
        ...(files.includes('R') ? [file(`${A}/Séances/${String(n).padStart(2, '0')} - S${n}/Compte-rendu.md`, 'fini')] : []),
        ...(files === '' ? [file(`${A}/Séances/${String(n).padStart(2, '0')} - S${n}/Journal.md`)] : []),
      ]),
    ])
  const proposed = (...sessions: [number, string][]) => proposedSession(vaultOf(...sessions))?.number

  it('ticket: 05 with a report, 06 without: proposes 06', () => {
    expect(proposed([5, 'PR'], [6, 'P'])).toBe(6)
  })

  it("Allan's vault: 01 to 05 prepared, only 05 with a report: proposes 05, the last prepared", () => {
    expect(proposed([1, 'P'], [2, 'P'], [3, 'P'], [4, 'P'], [5, 'PR'])).toBe(5)
  })

  it('no report: proposes the last prepared session', () => {
    expect(proposed([1, 'P'], [2, 'P'], [3, 'P'])).toBe(3)
  })

  it('never proposes a session without a preparation', () => {
    expect(proposed([1, 'PR'], [2, 'P'], [3, 'R'], [4, ''])).toBe(2)
    expect(proposed([1, 'R'], [2, ''])).toBeUndefined()
  })

  it('no preparation: proposes nothing', () => {
    expect(proposedSession(buildVaultModel([]))).toBeUndefined()
  })

  describe('a report is a file here, whatever it holds (sweep 4.5)', () => {
    const S = `${A}/Séances`
    const prepared = (report: string) =>
      proposedSession(
        buildVaultModel([
          file(`${A}/Aventure.md`),
          file(`${S}/01 - Un/Préparation.md`, '# P'),
          file(`${S}/02 - Deux/Préparation.md`, '# Q'),
          file(`${S}/02 - Deux/Compte-rendu.md`, report),
          file(`${S}/03 - Trois/Préparation.md`, '# R'),
        ]),
      )?.number
    it('Compte-rendu vide: counts as played, the next prepared session is proposed', () => {
      expect(prepared('---\ntype: compte-rendu\n---\n')).toBe(3)
    })
    it('titres seuls: counts as played', () => {
      expect(prepared('# Partie\n## Scène')).toBe(3)
    })
    it('journal seul: a journal alone does not count as played', () => {
      const model = buildVaultModel([
        file(`${A}/Aventure.md`),
        file(`${S}/01 - Un/Préparation.md`, '# P'),
        file(`${S}/02 - Deux/Préparation.md`, '# Q'),
        file(`${S}/02 - Deux/Journal.md`, '- 21:12 · La porte · Une note. ^nk3fb02'),
      ])
      expect(proposedSession(model)?.number).toBe(2)
    })
  })
})

describe('chooseAdventure', () => {
  it('prefers folders that hold an Aventure.md', () => {
    expect(chooseAdventure([{ name: 'A', hasAdventureFile: false }, { name: 'B', hasAdventureFile: true }])).toEqual({
      adventure: 'B',
      adventures: ['B'],
      missing: null,
      diagnostics: [],
    })
  })

  it('falls back to any folder, with a diagnostic', () => {
    expect(chooseAdventure([{ name: 'A', hasAdventureFile: false }])).toEqual({
      adventure: 'A',
      adventures: ['A'],
      missing: null,
      diagnostics: [{ message: 'Aventure.md manquant', path: 'Aventures/A' }],
    })
    expect(chooseAdventure([])).toEqual({ adventure: null, adventures: [], missing: null, diagnostics: [] })
  })

  const both = [
    { name: 'Zèbre', hasAdventureFile: true },
    { name: 'Abysses', hasAdventureFile: true },
    { name: 'Brouillon', hasAdventureFile: false },
  ]

  it('lists the adventures by alphabetical order, without a folder lacking Aventure.md, and opens the first', () => {
    expect(chooseAdventure(both)).toEqual({ adventure: 'Abysses', adventures: ['Abysses', 'Zèbre'], missing: null, diagnostics: [] })
  })

  it('opens the adventure wanted, compared by name', () => {
    expect(chooseAdventure(both, 'zèbre')).toMatchObject({ adventure: 'Zèbre', missing: null, diagnostics: [] })
  })

  it('a wanted adventure gone from the vault: the first opens, and the wanted one is missing', () => {
    expect(chooseAdventure(both, 'Disparue')).toEqual({
      adventure: 'Abysses',
      adventures: ['Abysses', 'Zèbre'],
      missing: 'Disparue',
      diagnostics: [],
    })
    // A folder without Aventure.md is not an adventure: wanting it gives the first.
    expect(chooseAdventure(both, 'Brouillon')).toMatchObject({ adventure: 'Abysses', missing: 'Brouillon' })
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

describe('rule sheets of the grimoire (story 2.9)', () => {
  const rule = (path: string, properties: string, body = '') => file(`Grimoire/${path}`, `---\n${properties}\n---\n${body}`)
  const model = buildVaultModel([
    file(`${A}/Aventure.md`),
    rule('Repos.md', 'type: regle\nmots_cles: [repos, récupération rapide, 3]\nsource: "  COF p. 220-222 "', '# Repos\n\n## Récupération rapide\nUn texte.'),
    rule('Combat/Attaque surprise.md', 'type: Règle\nmots_cles: surprise\nsource: maison'),
    rule('Sans source.md', 'type: regle\nsource: "  "'),
    rule('Pas une règle.md', 'type: note\nsource: COF'),
    file('Grimoire/Sans propriétés.md', '# Rien'),
  ])

  it('reads every `type: regle` file of Grimoire/, at any depth: name, keywords as a list, source, body without its # title', () => {
    expect(model.rules.map(({ key, name, keywords, source, path }) => ({ key, name, keywords, source, path }))).toEqual([
      { key: 'attaque surprise', name: 'Attaque surprise', keywords: ['surprise'], source: 'maison', path: 'Grimoire/Combat/Attaque surprise.md' },
      { key: 'repos', name: 'Repos', keywords: ['repos', 'récupération rapide', '3'], source: 'COF p. 220-222', path: 'Grimoire/Repos.md' },
      { key: 'sans source', name: 'Sans source', keywords: [], source: undefined, path: 'Grimoire/Sans source.md' },
    ])
    expect(model.rules[1].blocks.map((b) => b.type)).toEqual(['subheading', 'paragraph'])
  })

  it('reports a rule without source, its path given; the rule keys stay those of every file of Grimoire/', () => {
    expect(model.diagnostics).toEqual([{ message: expect.stringContaining('source'), path: 'Grimoire/Sans source.md' }])
    expect(model.ruleKeys.sort()).toEqual(['attaque surprise', 'pas une regle', 'repos', 'sans proprietes', 'sans source'])
  })

  it('reads the same rules whatever the adventure (AD-6: the grimoire is shared)', () => {
    const files = [rule('Repos.md', 'type: regle\nsource: COF')]
    const a = buildVaultModel([file('Aventures/A/Aventure.md'), ...files])
    const b = buildVaultModel([file('Aventures/B/Aventure.md'), ...files])
    expect(a.rules).toEqual(b.rules)
    expect(a.rules.map((r) => r.name)).toEqual(['Repos'])
  })
})

describe('journal of each session (story 3.13)', () => {
  const S = `${A}/Séances/02 - Deux`
  const header = '---\ntype: journal\nseance: "02"\n---\n\n'
  const line = (id: string, text: string) => `- 20:41 · La porte · ${text} ^${id}`
  const journalOf = (...files: Array<{ path: string; text: string; id?: string; created?: string; journalMark?: boolean }>) =>
    buildVaultModel([file(`${A}/Aventure.md`), file(`${S}/Préparation.md`, '# P'), ...files]).sessions[0].journal

  it('gives no line to a session without a journal, or with an empty one', () => {
    expect(journalOf()).toEqual([])
    expect(journalOf(file(`${S}/Journal.md`, header))).toEqual([])
  })

  it('reads the journal lines in order, any other line kept as written at its place', () => {
    const lines = journalOf(file(`${S}/Journal.md`, `${header}${line('na', 'Un')}\nPause pizza\n\n## Fin\n${line('nb', 'Deux')}\n`))
    expect(lines).toEqual([
      { kind: 'note', note: { id: 'na', time: '20:41', scene: 'La porte', text: 'Un' } },
      { kind: 'raw', text: 'Pause pizza' },
      { kind: 'raw', text: '## Fin' },
      { kind: 'note', note: { id: 'nb', time: '20:41', scene: 'La porte', text: 'Deux' } },
    ])
  })

  it('reads the marked journal, whatever its name, and never an unmarked Journal.md beside it', () => {
    const lines = journalOf(
      { id: 'b', path: `${S}/Journal.md`, text: line('nj', 'Journal'), created: '2026-01-01T00:00:00Z' },
      { id: 'a', path: `${S}/Notes.md`, text: line('nn', 'Notes'), created: '2026-02-01T00:00:00Z', journalMark: true },
    )
    expect(lines.map((l) => (l.kind === 'note' ? l.note.id : l.text))).toEqual(['nn'])
  })

  it('reads the oldest of two unmarked Journal.md (Drive allows the same name twice), and nothing of another file', () => {
    const lines = journalOf(
      { id: 'a', path: `${S}/Journal.md`, text: line('nnew', 'Récent'), created: '2026-02-01T00:00:00Z' },
      { id: 'b', path: `${S}/Journal.md`, text: line('nold', 'Ancien'), created: '2026-01-01T00:00:00Z' },
      { id: 'c', path: `${S}/Notes.md`, text: line('nx', 'Autre'), created: '2025-01-01T00:00:00Z' },
    )
    expect(lines.map((l) => (l.kind === 'note' ? l.note.id : l.text))).toEqual(['nold'])
  })

  it('gives no line from the preparation or the report of the session', () => {
    expect(journalOf(file(`${S}/Compte-rendu.md`, line('nr', 'Pas une note')))).toEqual([])
  })
})
