import { describe, expect, it } from 'vitest'
import { entityCards, linkName, sceneId, sessionEntities, type EntityKind } from './entities'
import { inlineText, type Block } from './preparation'
import { buildVaultModel, type VaultFile } from './vault'

const A = 'Aventures/Port Ulysse'
const S = `${A}/Séances/05 - Main tendue`
const file = (path: string, text = ''): VaultFile => ({ path, text })
const sheet = (type: string, extra: string) => `---\ntype: ${type}\n${extra}\n---\n\n# Fiche\n`

const BASE = [
  file(`${A}/Aventure.md`, '---\ntype: aventure\n---'),
  file(`${A}/Personnages/Zéphine Cordelâche.md`, sheet('personnage', 'role: pnj\nresume: Aubergiste du Chat Pito')),
  file(`${A}/Personnages/Malandir.md`, sheet('personnage', 'role: pj\nresume: Elfe magicien')),
  file(`${A}/Personnages/Zinédine.md`, sheet('personnage', 'role: pj\nresume: Demi-orc guerrier')),
  file(`${A}/Lieux/Le Chat Pito.md`, sheet('lieu', 'resume: Auberge du port')),
  file(`${A}/Factions/Les Honnêtes Charpentiers.md`, sheet('faction', 'resume: Guilde des charpentiers')),
  file('Grimoire/Bandits.md', '---\ntype: regle\n---'),
]

/** Entities of session 05 built from its preparation (and report), by group. */
function panel(preparation: string, report?: string) {
  const files = [...BASE, file(`${S}/Préparation.md`, preparation)]
  if (report !== undefined) files.push(file(`${S}/Compte-rendu.md`, report))
  const model = buildVaultModel(files)
  return sessionEntities(model, model.sessions[0])
}

function group(result: ReturnType<typeof panel>, kind: EntityKind) {
  return result.groups.find((g) => g.kind === kind)?.entities.map((e) => [e.name, e.summary]) ?? []
}

const allNames = (result: ReturnType<typeof panel>) => result.groups.flatMap((g) => g.entities.map((e) => e.name))

describe('sessionEntities — one test per row of the matrix', () => {
  it('cited sheet: in PNJ with its resume', () => {
    expect(group(panel('# P\n## S\nOn croise [[Zéphine Cordelâche]].'), 'npc')).toEqual([
      ['Zéphine Cordelâche', 'Aubergiste du Chat Pito'],
    ])
  })

  it('pnj callout without sheet: in PNJ with its first line', () => {
    expect(group(panel('# P\n## S\n> [!pnj] Brom\n> Docker bougon.\n> Il boit trop.'), 'npc')).toEqual([
      ['Brom', 'Docker bougon.'],
    ])
  })

  it('sheet and callout with the same key: a single entry, with the sheet resume', () => {
    const result = panel('# P\n## S\n> [!pnj] Zephine cordelache\n> Autre résumé.\n\n[[Zéphine Cordelâche]]')
    expect(group(result, 'npc')).toEqual([['Zéphine Cordelâche', 'Aubergiste du Chat Pito']])
  })

  it('alias and path: resolved to the sheet, shown by the sheet name', () => {
    const result = panel(
      "# P\n## S\n[[Zéphine Cordelâche|l'aubergiste]] au [[Aventures/Port Ulysse/Lieux/Le Chat Pito|Chat]], [[Les Honnêtes Charpentiers.md]].",
    )
    expect(group(result, 'npc')).toEqual([['Zéphine Cordelâche', 'Aubergiste du Chat Pito']])
    expect(group(result, 'place')).toEqual([['Le Chat Pito', 'Auberge du port']])
    expect(group(result, 'faction')).toEqual([['Les Honnêtes Charpentiers', 'Guilde des charpentiers']])
    expect(group(result, 'mentioned')).toEqual([])
  })

  it('PJ not cited: every PJ of the adventure is there', () => {
    expect(group(panel('# P\n## S\nRien.'), 'pc')).toEqual([
      ['Malandir', 'Elfe magicien'],
      ['Zinédine', 'Demi-orc guerrier'],
    ])
  })

  it('name without sheet: in « Aussi cités », without summary', () => {
    expect(group(panel('# P\n## S\nArrivée à [[Port Ulysse]].'), 'mentioned')).toEqual([['Port Ulysse', undefined]])
  })

  it('excluded links: rule, session file, other extension, empty link, path into Grimoire', () => {
    const result = panel(
      '# P\n## S\n[[Bandits|bandit de base]], [[Aventures/Port Ulysse/Séances/04 - X/Préparation|séance 4]], ' +
        '[[livre.pdf]], ![[carte.png]], [[ ]], [[Compte-rendu]], [[Grimoire/Inconnue]].',
    )
    expect(allNames(result)).toEqual(['Malandir', 'Zinédine'])
  })

  it('duplicates: one entry for an entity cited five times, in the preparation and the report', () => {
    const result = panel(
      '# P\n## S\n[[Le Chat Pito]] [[le chat pito]]\n## T\n[[Le Chat Pito|auberge]] [[Le Chat Pito]]',
      '---\ntype: compte-rendu\nseance: "05"\n---\n\nRetour au [[Le Chat Pito]], puis [[Quarnelle]].',
    )
    expect(group(result, 'place')).toEqual([['Le Chat Pito', 'Auberge du port']])
    expect(group(result, 'mentioned')).toEqual([['Quarnelle', undefined]])
  })

  it('entities per scene: a scene that cites A and has B in a pnj callout gives scene → {A, B}', () => {
    const result = panel('# Partie\nIntro [[Port Ulysse]].\n## Arrivée\n[[Le Chat Pito]]\n> [!pnj] Brom\n> Docker.\n## Départ\nRien.')
    const arrival = { part: 1, scene: 1, title: 'Arrivée' }
    expect(result.scenes).toEqual([
      { key: arrival, id: sceneId(arrival), entityKeys: ['le chat pito', 'brom'] },
      { key: { part: 1, scene: 2, title: 'Départ' }, id: '1/2/Départ', entityKeys: [] },
    ])
    const all = result.groups.flatMap((g) => g.entities)
    expect(all.find((e) => e.key === 'brom')?.sceneKeys).toEqual([sceneId(arrival)])
    // Cited outside any scene: in the session, in no scene.
    expect(all.find((e) => e.key === 'port ulysse')?.sceneKeys).toEqual([])
  })

  it('no NPC: the PNJ group is there, empty', () => {
    const result = panel('# P\n## S\nLe calme.')
    expect(result.groups.map((g) => g.kind)).toEqual(['pc', 'npc', 'place', 'faction', 'mentioned'])
    expect(group(result, 'npc')).toEqual([])
  })
})

describe('sessionEntities — details', () => {
  it('a name first cited by a link, then given a pnj callout, moves to PNJ with the callout summary', () => {
    const result = panel('# P\n## S\n[[Brom]]\n## T\n> [!pnj] Brom\n> Docker.')
    expect(group(result, 'npc')).toEqual([['Brom', 'Docker.']])
    expect(group(result, 'mentioned')).toEqual([])
  })

  it('a sheet without resume takes the first line of its pnj callout', () => {
    const model = buildVaultModel([
      ...BASE,
      file(`${A}/Personnages/Brom.md`, sheet('personnage', 'role: pnj')),
      file(`${S}/Préparation.md`, '# P\n## S\n> [!pnj] Brom\n> Docker.'),
    ])
    const npcs = sessionEntities(model, model.sessions[0]).groups[1].entities
    expect(npcs.map((e) => [e.name, e.summary])).toEqual([['Brom', 'Docker.']])
  })

  it('keeps the reading order in a scene: a pnj callout before a link comes first', () => {
    const result = panel('# P\n## S\n> [!pnj] Brom\n> Docker.\n\nPuis [[Le Chat Pito]].')
    expect(result.scenes[0].entityKeys).toEqual(['brom', 'le chat pito'])
  })

  it('resolves a dotted sheet name that is no attachment', () => {
    const model = buildVaultModel([
      ...BASE,
      file(`${A}/Personnages/Dr.No.md`, sheet('personnage', 'role: pnj\nresume: Savant')),
      file(`${S}/Préparation.md`, '# P\n## S\n[[Dr.No]] et [[Dr.No.md|lui]]'),
    ])
    const npcs = sessionEntities(model, model.sessions[0]).groups[1].entities
    expect(npcs.map((e) => [e.name, e.summary])).toEqual([['Dr.No', 'Savant']])
  })

  it('a name that is both a rule and a pnj callout counts in every scene that links it, whatever the order', () => {
    const callout = '> [!pnj] Bandits\n> Trois coupe-jarrets.'
    for (const [first, second] of [[callout, '[[Bandits]]'], ['[[Bandits]]', callout]]) {
      const result = panel(`# P\n## Un\n${first}\n## Deux\n${second}`)
      expect(result.scenes.map((s) => s.entityKeys)).toEqual([['bandits'], ['bandits']])
      expect(group(result, 'npc')).toEqual([['Bandits', 'Trois coupe-jarrets.']])
    }
  })

  it('sorts each group by French alphabetical order', () => {
    const result = panel('# P\n## S\n[[Éole]] [[Zorg]] [[Ange]]')
    expect(group(result, 'mentioned').map(([name]) => name)).toEqual(['Ange', 'Éole', 'Zorg'])
  })
})

describe('linkName', () => {
  it('takes the last segment, without .md nor #section', () => {
    expect(linkName('a/b/Le Chat Pito.md#Salle')).toEqual({
      key: 'le chat pito',
      name: 'Le Chat Pito',
      inGrimoire: false,
      attachment: false,
    })
  })

  it('keeps a name with a dot that is no extension', () => {
    expect(linkName('M. Dupont')?.name).toBe('M. Dupont')
    expect(linkName('Version 1.2')?.name).toBe('Version 1.2')
    expect(linkName('Dr.No')).toMatchObject({ name: 'Dr.No', attachment: false })
    expect(linkName('livre.PDF')?.attachment).toBe(true)
  })

  it('drops .md whatever its case, and trims the segments and the name', () => {
    expect(linkName('Lieux/Port Ulysse.md#Quai')?.name).toBe('Port Ulysse')
    expect(linkName('Fiche.MD')).toMatchObject({ name: 'Fiche', attachment: false })
    expect(linkName('Zéphine')?.name).toBe('Zéphine')
    expect(linkName(' Grimoire / Repos ')).toMatchObject({ name: 'Repos', inGrimoire: true })
    expect(linkName(' Port Ulysse .md ')?.name).toBe('Port Ulysse')
  })

  it('is null for an empty link or a session file', () => {
    expect(linkName('')).toBeNull()
    expect(linkName(' / #Quai')).toBeNull()
    expect(linkName('Séances/05 - Main tendue/Préparation.md')).toBeNull()
  })

  it('marks a known attachment extension, not an unknown one', () => {
    expect(linkName('plan.pdf')?.attachment).toBe(true)
    expect(linkName('plan.xyz')?.attachment).toBe(false)
  })
})

const ZEPHINE = [
  '---',
  'type: personnage',
  'role: pnj',
  'resume: Aubergiste du Chat Pito',
  'statut: vivante',
  'faction: "[[Les Honnêtes Charpentiers]]"',
  'lieu: [[Le Chat Pito]]',
  '---',
  '',
  '%% secret du MJ %%',
  '# Zéphine Cordelâche',
  '',
  'Elle tient le [[Le Chat Pito]].',
  '',
  '## Secrets',
  '',
  '> [!secret] Dette',
  '> Elle doit de l\'argent.',
].join('\n')

/** Cards of session 05, with a full sheet for Zéphine. */
function cards(preparation: string) {
  const files = BASE.map((f) => (f.path.endsWith('Zéphine Cordelâche.md') ? file(f.path, ZEPHINE) : f))
  const model = buildVaultModel([...files, file(`${S}/Préparation.md`, preparation)])
  return { model, session: model.sessions[0], ...entityCards(model, model.sessions[0]) }
}

const plain = (blocks: readonly Block[]) =>
  blocks.map((b) => (b.type === 'paragraph' || b.type === 'subheading' ? `${b.type}:${inlineText(b.children)}` : b.type))

describe('entityCards — one test per row of the matrix', () => {
  it('sheet row: name, summary, statut/faction/lieu with their links, body without title, properties nor comments', () => {
    const card = cards('# P\n## S\nOn croise [[Zéphine Cordelâche]].').cards.get('zephine cordelache')
    expect(card).toMatchObject({ name: 'Zéphine Cordelâche', kind: 'npc', hasSheet: true, summary: 'Aubergiste du Chat Pito' })
    expect(card?.meta.map((m) => [m.key, inlineText(m.value), m.value.filter((i) => i.type === 'wikiLink').length])).toEqual([
      ['statut', 'vivante', 0],
      ['faction', 'Les Honnêtes Charpentiers', 1],
      ['lieu', 'Le Chat Pito', 1],
    ])
    expect(plain(card?.blocks ?? [])).toEqual(['paragraph:Elle tient le Le Chat Pito.', 'subheading:Secrets', 'callout'])
  })

  it('link with alias: resolves to the same card', () => {
    const { resolve } = cards("# P\n## S\n[[Zéphine Cordelâche|l'aubergiste]]")
    expect(resolve('Zéphine Cordelâche')).toBe('zephine cordelache')
    expect(resolve('Aventures/Port Ulysse/Personnages/zephine cordelache.md#Secrets')).toBe('zephine cordelache')
  })

  it('pnj callout without sheet: its name and the content of the callout', () => {
    const card = cards('# P\n## S\n> [!pnj] Brom\n> Docker bougon.\n> Il boit trop.').cards.get('brom')
    expect(card).toMatchObject({ name: 'Brom', kind: 'npc', hasSheet: false, meta: [], sceneTitles: ['S'] })
    expect(card?.summary).toBeUndefined()
    expect(plain(card?.blocks ?? [])).toEqual(['paragraph:Docker bougon.\nIl boit trop.'])
  })

  it('pnj callout with a title only: its scenes, since it has no content', () => {
    const card = cards('# P\n## Le quai\n> [!pnj] Brom\n\n## La halle\nRien.').cards.get('brom')
    expect(card).toMatchObject({ name: 'Brom', hasSheet: false, blocks: [], sceneTitles: ['Le quai'] })
  })

  it('link in a sheet: a sheet of the adventure opens, cited in the session or not', () => {
    const { resolve, cards: all } = cards('# P\n## S\n[[Zéphine Cordelâche]]')
    expect(resolve('Le Chat Pito')).toBe('le chat pito')
    expect(all.get('le chat pito')).toMatchObject({ name: 'Le Chat Pito', kind: 'place', hasSheet: true })
  })

  it('name without sheet: a minimal card with the titles of the scenes that cite it', () => {
    const { cards: all, resolve } = cards('# P\n## Le quai\n[[Quarnelle]]\n## Le pont\nRien.\n## La halle\n[[Quarnelle]]')
    expect(all.get('quarnelle')).toEqual({
      key: 'quarnelle',
      name: 'Quarnelle',
      kind: 'mentioned',
      hasSheet: false,
      meta: [],
      blocks: [],
      sceneTitles: ['Le quai', 'La halle'],
    })
    expect(resolve('Quarnelle')).toBe('quarnelle')
  })

  it('inert links: rule, attachment, session file, path into Grimoire, name cited nowhere', () => {
    const { resolve } = cards('# P\n## S\n[[Bandits]] [[livre.pdf]]')
    for (const target of ['Bandits', 'livre.pdf', 'Préparation', 'Grimoire/Le Chat Pito', 'Inconnu', '']) {
      expect(resolve(target)).toBeNull()
    }
  })
})
