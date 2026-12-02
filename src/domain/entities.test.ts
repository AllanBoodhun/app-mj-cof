import { describe, expect, it } from 'vitest'
import { linkName, sceneId, sessionEntities, type EntityKind } from './entities'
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
})
