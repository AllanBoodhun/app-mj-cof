import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { IMPLICIT_PART_TITLE } from './glossary'
import { analyzePreparation, analyzePreparationWithOutline, inlineText, type Block, type Callout } from './preparation'

/** The outline part of `analyzePreparationWithOutline`. */
const outlineOf = (markdown: string) => analyzePreparationWithOutline(markdown).outline

describe('analyzePreparationWithOutline: outline', () => {
  it('lists parts and scenes in order, ignoring frontmatter and deeper headings', () => {
    const md = [
      '---',
      'type: preparation',
      'seance: "01"',
      '---',
      '# Acte I : *Arrivée*',
      '## La porte du [[Port Ulysse|port]]',
      '### Détails libres',
      'Du texte.',
      '## Le marché',
      '# Acte II',
      '## Le pont',
    ].join('\n')
    const outline = outlineOf(md)
    expect(outline.parts).toEqual([
      { title: 'Acte I : Arrivée', implicit: false, scenes: ['La porte du port', 'Le marché'] },
      { title: 'Acte II', implicit: false, scenes: ['Le pont'] },
    ])
    expect(outline.diagnostics).toEqual([])
  })

  it('puts scenes written before any part in an implicit part', () => {
    const outline = outlineOf('## Prologue\n\n# Partie 1\n## Scène A\n')
    expect(outline.parts).toEqual([
      { title: IMPLICIT_PART_TITLE, implicit: true, scenes: ['Prologue'] },
      { title: 'Partie 1', implicit: false, scenes: ['Scène A'] },
    ])
  })

  it('returns no part and a diagnostic when there is no heading', () => {
    const outline = outlineOf('Juste du texte.\n\n### Une sous-section')
    expect(outline.parts).toEqual([])
    expect(outline.diagnostics).toHaveLength(1)
  })

  it('reports duplicate and empty scene titles without throwing', () => {
    const outline = outlineOf('# P\n## A\n## A\n##\n')
    expect(outline.parts[0].scenes).toEqual(['A', 'A', ''])
    expect(outline.diagnostics.map((d) => d.line)).toEqual([3, 4])
  })

  it('drops Obsidian comments and raw HTML from titles', () => {
    const outline = outlineOf('# Acte <span>I</span>\n## Le pont %%piège caché%% du nord\n')
    expect(outline.parts).toEqual([{ title: 'Acte I', implicit: false, scenes: ['Le pont du nord'] }])
  })

  it('handles an empty file', () => {
    expect(outlineOf('').parts).toEqual([])
  })
})

const VALID = '---\ntype: preparation\nseance: "02"\n---\n'
const md = (...lines: string[]) => lines.join('\n')

function callouts(blocks: readonly Block[]): Callout[] {
  return blocks.filter((b): b is Callout => b.type === 'callout')
}

describe('analyzePreparation — matrix', () => {
  it('complete preparation: parts, scenes, sub-sections, the seven callout types and NPCs', () => {
    const { preparation, diagnostics } = analyzePreparation(
      md(
        VALID,
        '# Partie A',
        '## Scène 1',
        '> [!lire] À voix haute',
        '> Texte lu.',
        '',
        '> [!PNJ] Élise Marbre',
        '> Aubergiste méfiante.',
        '> Deuxième ligne.',
        '',
        '### Détails',
        '> [!secret]',
        '> Le trésor est faux.',
        '',
        '> [!stats] Élise',
        '> - DEF 12',
        '',
        '## Scène 2',
        '> [!rencontres]',
        '> Des loups.',
        '',
        '# Partie B',
        '## Scène 3',
        '> [!Règle] Chute',
        '> 1d6 par 3 m.',
        '',
        '> [!Hors-Source]',
        '> Inventé.',
      ),
    )
    expect(diagnostics).toEqual([])
    expect(preparation.parts.map((p) => [p.title, p.scenes.map((s) => s.title)])).toEqual([
      ['Partie A', ['Scène 1', 'Scène 2']],
      ['Partie B', ['Scène 3']],
    ])
    const [s1, s2] = preparation.parts[0].scenes
    const s3 = preparation.parts[1].scenes[0]
    expect(callouts(s1.blocks).map((c) => c.kind)).toEqual(['lire', 'pnj', 'secret', 'stats'])
    expect(callouts(s2.blocks).map((c) => c.kind)).toEqual(['rencontres'])
    expect(callouts(s3.blocks).map((c) => [c.kind, c.rawKind])).toEqual([
      ['regle', 'Règle'],
      ['hors-source', 'Hors-Source'],
    ])
    expect(s1.blocks.map((b) => b.type)).toEqual(['callout', 'callout', 'subheading', 'callout', 'callout'])
    const lire = callouts(s1.blocks)[0]
    expect(inlineText(lire.title)).toBe('À voix haute')
    expect(lire.blocks).toEqual([{ type: 'paragraph', children: [{ type: 'text', value: 'Texte lu.' }] }])
    expect(s1.npcs).toEqual([
      { name: 'Élise Marbre', key: 'elise marbre', summary: 'Aubergiste méfiante.', blocks: callouts(s1.blocks)[1].blocks, line: 11 },
    ])
    expect(s1.npcs[0].blocks).not.toHaveLength(0)
    expect(preparation.npcs).toEqual(s1.npcs)
  })

  it('reads the folded state of a callout from + and -', () => {
    const { preparation } = analyzePreparation(md('## S', '> [!lire]- a', '', '> [!lire]+ b', '', '> [!lire] c'))
    expect(callouts(preparation.parts[0].scenes[0].blocks).map((c) => c.folded)).toEqual([true, false, null])
  })

  it('scene before any part: implicit part', () => {
    const { preparation } = analyzePreparation(md(VALID, '## Prologue', 'Texte.', '# Partie 1', '## Scène A'))
    expect(preparation.parts.map((p) => [p.title, p.implicit])).toEqual([
      [IMPLICIT_PART_TITLE, true],
      ['Partie 1', false],
    ])
  })

  it('text before the first heading is kept in the preamble; text under a part is the part content', () => {
    const { preparation, diagnostics } = analyzePreparation(
      md(VALID, 'Un rappel.', '', '### Mémo', '# Partie', 'Intro de partie.', '## Scène'),
    )
    expect(diagnostics).toEqual([])
    expect(preparation.preamble.map((b) => b.type)).toEqual(['paragraph', 'subheading'])
    expect(preparation.parts[0].blocks).toEqual([
      { type: 'paragraph', children: [{ type: 'text', value: 'Intro de partie.' }] },
    ])
    expect(preparation.parts[0].scenes[0].blocks).toEqual([])
  })

  it('links: [[Nom]], [[Nom|alias]], ![[x]] and an alias in a GFM table', () => {
    const { preparation } = analyzePreparation(
      md(
        '## Scène [[Titre]]',
        'Voir [[Nom]], [[Autre|un alias]] et ![[carte.png]].',
        '',
        '| Qui | Où |',
        '|-----|----|',
        '| [[Brom\\|le nain]] | ici |',
      ),
    )
    const scene = preparation.parts[0].scenes[0]
    expect(scene.title).toBe('Scène Titre')
    expect(scene.links).toEqual([
      { type: 'wikiLink', target: 'Titre', embed: false },
      { type: 'wikiLink', target: 'Nom', embed: false },
      { type: 'wikiLink', target: 'Autre', alias: 'un alias', embed: false },
      { type: 'wikiLink', target: 'carte.png', embed: true },
      { type: 'wikiLink', target: 'Brom', alias: 'le nain', embed: false },
    ])
    expect(preparation.links).toEqual(scene.links)
    const [paragraph, table] = scene.blocks
    expect(paragraph.type === 'paragraph' && inlineText(paragraph.children)).toBe(
      'Voir Nom, un alias et carte.png.',
    )
    expect(table.type === 'table' && table.rows.map((row) => row.map(inlineText))).toEqual([
      ['Qui', 'Où'],
      ['le nain', 'ici'],
    ])
  })

  it('unknown callout becomes generic with a diagnostic; the outermost callout gives the type', () => {
    const { preparation, diagnostics } = analyzePreparation(
      md(
        VALID,
        '## S',
        '> [!astuce] Conseil',
        '> Respirer.',
        '',
        '> [!secret] Caché',
        '> > [!pnj] Ombre',
        '> > Un espion.',
      ),
    )
    const [astuce, secret] = callouts(preparation.parts[0].scenes[0].blocks)
    expect([astuce.kind, astuce.rawKind]).toEqual(['generique', 'astuce'])
    expect(secret.kind).toBe('secret')
    expect(secret.blocks.map((b) => b.type)).toEqual(['callout'])
    expect(preparation.parts[0].scenes[0].npcs).toEqual([])
    expect(diagnostics).toEqual([{ message: 'Encadré de type inconnu : astuce', line: 7 }])
  })

  it('an unknown callout nested in a typed callout gives no diagnostic', () => {
    const { preparation, diagnostics } = analyzePreparation(
      md(VALID, '## S', '> [!secret] T', '> > [!astuce] Interne', '> > texte'),
    )
    const [secret] = callouts(preparation.parts[0].scenes[0].blocks)
    expect(secret.kind).toBe('secret')
    expect(callouts(secret.blocks).map((c) => [c.kind, c.rawKind])).toEqual([['generique', 'astuce']])
    expect(diagnostics).toEqual([])
  })

  it('collects wikilinks of part titles into the preparation links, in reading order', () => {
    const { preparation } = analyzePreparation(md('Voir [[A]].', '# Le [[Port]]', 'Vers [[B]].', '## S [[C]]', '[[D]]'))
    expect(preparation.parts[0].title).toBe('Le Port')
    expect(preparation.links.map((l) => l.target)).toEqual(['A', 'Port', 'B', 'C', 'D'])
  })

  it('faulty titles: empty and duplicate scenes are kept, with one diagnostic each', () => {
    const { preparation, diagnostics } = analyzePreparation(md(VALID, '# P', '## A', '## A', '##', '# Q', '## A'))
    expect(preparation.parts.map((p) => p.scenes.map((s) => s.title))).toEqual([['A', 'A', ''], ['A']])
    expect(diagnostics.map((d) => d.line)).toEqual([8, 9])
    expect(diagnostics[0].message).toContain('double')
    expect(diagnostics[1].message).toContain('sans titre')
  })

  it('properties: values are read and every gap with AD-5 is a diagnostic', () => {
    const missing = analyzePreparation('# P\n## S')
    expect(missing.preparation.properties).toEqual({})
    expect(missing.diagnostics.map((d) => d.message)).toEqual([
      expect.stringContaining('« type » absente'),
      expect.stringContaining('« seance » absente'),
    ])

    const wrong = analyzePreparation('---\ntype: journal\nseance: 2\nautre: [1, 2]\n---\n# P\n## S')
    expect(wrong.preparation.properties).toEqual({ type: 'journal', seance: 2, autre: [1, 2] })
    expect(wrong.diagnostics.map((d) => d.message)).toEqual([
      expect.stringContaining('« type » inattendue : journal'),
      expect.stringContaining('« seance » non textuelle'),
    ])

    const ok = analyzePreparation(md(VALID, '# P', '## S'))
    expect(ok.preparation.properties).toEqual({ type: 'preparation', seance: '02' })
    expect(ok.diagnostics).toEqual([])
  })

  it('broken input: empty, invalid YAML or arbitrary Markdown never throws', () => {
    const empty = analyzePreparation('')
    expect(empty.preparation).toEqual({ properties: {}, preamble: [], parts: [], links: [], npcs: [] })
    expect(empty.diagnostics.length).toBeGreaterThan(0)

    const badYaml = analyzePreparation('---\ntype: [preparation\nseance: "01\n---\n# P\n## S')
    expect(badYaml.diagnostics).toEqual([{ message: 'Propriétés YAML illisibles', line: 3 }])
    expect(badYaml.preparation.properties).toEqual({})
    const notMapping = analyzePreparation('---\n- liste\n---\n# P\n## S')
    expect(notMapping.diagnostics).toEqual([
      { message: 'Les propriétés YAML ne forment pas une liste de clés', line: 1 },
    ])
    expect(badYaml.preparation.parts[0].scenes.map((s) => s.title)).toEqual(['S'])

    const inputs = [
      '> [!]\n> vide',
      '> [!pnj]\n> sans nom',
      '[[]] [[|x]] ![[ ]] [[a|]]',
      '%% jamais fermé\n# P',
      '---\n- liste\n---\n',
      '---\n---\n',
      '```\n# pas un titre\n',
      '<script>alert(1)</script>\n## S',
      '[ref]: https://example.org\n[x][ref]',
      '\u0000￿\uD800',
      '#'.repeat(10) + ' trop profond\n' + '>'.repeat(200) + ' quote',
      '| a |\n|---|\n| [[x\\|y]] |',
    ]
    for (const input of inputs) {
      expect(() => analyzePreparation(input)).not.toThrow()
      expect(() => outlineOf(input)).not.toThrow()
    }
    expect(analyzePreparation(inputs[1]).diagnostics.map((d) => d.message)).toContain('Encadré pnj sans nom')
    expect(analyzePreparation(null as unknown as string).preparation.parts).toEqual([])
  })
})

describe('analyzePreparation — safe rendering (AD-6)', () => {
  it('drops raw HTML and %% comments, keeps line numbers', () => {
    const { preparation, diagnostics } = analyzePreparation(
      md('%% commentaire', 'sur deux lignes %%', '<div>bloc</div>', '', 'Texte <b>gras</b> %%caché%%fin.', '## S'),
    )
    expect(preparation.preamble).toEqual([
      { type: 'paragraph', children: [{ type: 'text', value: 'Texte gras fin.' }] },
    ])
    expect(preparation.parts[0].scenes[0].line).toBe(6)
    expect(JSON.stringify(preparation)).not.toMatch(/<|caché|commentaire|\bbloc\b/)
    expect(diagnostics.every((d) => !d.message.includes('Scène'))).toBe(true)
  })

  it('a multi-line comment inside a callout keeps the callout open', () => {
    const { preparation } = analyzePreparation(
      md('## S', '> [!secret] T', '> %% note', '> suite %%', '> Le secret.'),
    )
    const blocks = preparation.parts[0].scenes[0].blocks
    expect(blocks).toHaveLength(1)
    const [secret] = callouts(blocks)
    expect(secret.kind).toBe('secret')
    expect(secret.blocks).toEqual([{ type: 'paragraph', children: [{ type: 'text', value: 'Le secret.' }] }])
    expect(JSON.stringify(preparation)).not.toMatch(/note|suite/)
  })

  it('keeps only https: and mailto: links, and turns images into their alternative text', () => {
    const { preparation } = analyzePreparation(
      '[a](https://ok.org) [b](http://non.org) [c](javascript:alert(1)) [d](mailto:x@y.z) [e](./rel) ![alt](https://img.org/i.png) www.auto.org',
    )
    const paragraph = preparation.preamble[0]
    expect(paragraph.type).toBe('paragraph')
    if (paragraph.type !== 'paragraph') return
    const links = paragraph.children.filter((n) => n.type === 'externalLink')
    expect(links.map((l) => l.href)).toEqual(['https://ok.org', 'mailto:x@y.z'])
    expect(inlineText(paragraph.children)).toBe('a b c d e alt www.auto.org')
    expect(JSON.stringify(preparation)).not.toContain('img.org')
  })
})

describe('analyzePreparation — example vault', () => {
  const sessions = fileURLToPath(
    new URL("../../fixtures/vault-exemple/Aventures/La Crypte d'Essai/Séances/", import.meta.url),
  )
  const read = (folder: string) => readFileSync(`${sessions}${folder}/Préparation.md`, 'utf8')

  it("session 01: preamble, implicit part, NPC and the unknown 'astuce' callout", () => {
    const { preparation, diagnostics } = analyzePreparation(read("01 - L'arrivée"))
    expect(preparation.properties).toEqual({ type: 'preparation', seance: '01' })
    expect(preparation.preamble).toHaveLength(1)
    expect(preparation.parts.map((p) => [p.title, p.implicit, p.scenes.map((s) => s.title)])).toEqual([
      [IMPLICIT_PART_TITLE, true, ['Prologue sur la route']],
      ['Le village', false, ["L'auberge du Chaudron"]],
    ])
    const auberge = preparation.parts[1].scenes[0]
    expect(callouts(auberge.blocks).map((c) => c.kind)).toEqual(['lire', 'pnj', 'generique'])
    expect(auberge.npcs).toEqual([
      {
        name: 'Grimm Forgeval',
        key: 'grimm forgeval',
        summary: 'Forgeron bourru qui a fabriqué une clé étrange.',
        blocks: callouts(auberge.blocks)[1].blocks,
        line: 19,
      },
    ])
    expect(preparation.links.map((l) => l.target)).toEqual(['Combe-Grise'])
    expect(diagnostics).toEqual([{ message: 'Encadré de type inconnu : astuce', line: 23 }])
  })

  it('session 02: all callout types, nested and folded callouts, aliases, safe content, no diagnostic', () => {
    const { preparation, diagnostics } = analyzePreparation(read('02 - La crypte'))
    expect(diagnostics).toEqual([])
    expect(preparation.preamble).toEqual([])
    const [cimetiere, porte] = preparation.parts[0].scenes
    const salle = preparation.parts[1].scenes[0]
    const kinds = [cimetiere, porte, salle].flatMap((s) => callouts(s.blocks).map((c) => c.kind))
    expect(kinds).toEqual(['lire', 'rencontres', 'regle', 'hors-source', 'secret', 'pnj', 'stats'])
    expect(callouts(cimetiere.blocks)[1].folded).toBe(true)
    expect(callouts(porte.blocks)[0].folded).toBe(false)
    expect(cimetiere.links).toEqual([
      { type: 'wikiLink', target: 'Crypte oubliée', embed: false },
      { type: 'wikiLink', target: 'Rat géant', alias: 'rats géants', embed: false },
      { type: 'wikiLink', target: 'Veilleurs gris', embed: false },
      { type: 'wikiLink', target: 'Plan du cimetière', embed: true },
      { type: 'wikiLink', target: 'Combe-Grise', alias: 'notre village', embed: false },
    ])
    expect(porte.links.map((l) => l.target)).toEqual(['Attaque surprise'])
    // The `pnj` nested in the `secret` callout is typed by the outer one: no NPC.
    expect(salle.npcs.map((n) => [n.name, n.summary])).toEqual([
      ['Gardien de cendre', "Mort-vivant lent, qui protège l'autel."],
    ])
    expect(salle.blocks.at(-2)).toMatchObject({ type: 'subheading', depth: 3 })
    const text = JSON.stringify(preparation)
    expect(text).not.toMatch(/Notes du MJ|<div|<span|javascript:|plan\.png/)
    expect(text).toContain('https://example.org')
    expect(text).toContain('mailto:mj@example.org')
  })
})
