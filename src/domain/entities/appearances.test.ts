import { describe, expect, it } from 'vitest'
import { adventureAppearances, entityCards, excerpt, MAX_EXCERPT_LENGTH, sessionEntities } from '../entities'
import { nameSearch } from '../search'
import { buildVaultModel, type VaultFile } from '../vault'
import type { ExcerptPart } from './model'

const A = 'Aventures/Port Ulysse'
const file = (path: string, text = ''): VaultFile => ({ path, text })
const prep = (folder: string, text: string) => file(`${A}/Séances/${folder}/Préparation.md`, text)
const report = (folder: string, text: string) => file(`${A}/Séances/${folder}/Compte-rendu.md`, text)

const BASE = [
  file(`${A}/Aventure.md`, '---\ntype: aventure\n---'),
  file(`${A}/Personnages/Héloïse Brume.md`, '---\ntype: personnage\nrole: pj\nresume: Prêtresse humaine.\n---\n# Héloïse Brume\n'),
  file(`${A}/Personnages/Muet.md`, '---\ntype: personnage\nrole: pnj\n---\n# Muet\n'),
  file(`${A}/Lieux/Le Phare.md`, '---\ntype: lieu\n---\n# Le Phare\n\nTour blanche sur [[Le Phare|la jetée]].\n'),
  file('Grimoire/Repos.md', '---\ntype: regle\n---'),
]

const appearancesOf = (...files: VaultFile[]) => adventureAppearances(buildVaultModel([...BASE, ...files]))
const plain = (parts: readonly ExcerptPart[]) => parts.map((p) => (p.name ? `[${p.text}]` : p.text)).join('')

describe('adventureAppearances — rows of the matrix (story 2.5)', () => {
  it('Cité seulement dans une préparation: found, « mentioned », its session and the sentence of the link', () => {
    const all = appearancesOf(prep('01 - A', '# P\n## S\nRien.'), prep('02 - B', '# P\n## S\nOn parle de [[Quarnelle]] au port.'))
    const quarnelle = all.get('quarnelle')
    expect(quarnelle).toMatchObject({ name: 'Quarnelle', kind: 'mentioned', hasSheet: false, blocks: [] })
    expect(quarnelle?.origin).toMatchObject({ type: 'session', sessionNumber: 2, sessionTitle: 'B', file: 'preparation', otherSessions: 0 })
    expect(plain(quarnelle?.origin.excerpt ?? [])).toBe('On parle de [Quarnelle] au port.')
  })

  it('Cité dans trois séances: origin 03, two other sessions', () => {
    const all = appearancesOf(
      prep('01 - A', '# P\n## S\n[[Brom]] boit.'),
      prep('02 - B', '# P\n## S\n[[Brom]] dort.'),
      prep('03 - C', '# P\n## S\n[[Brom]] part.'),
    )
    expect(all.get('brom')?.origin).toMatchObject({ type: 'session', sessionNumber: 3, otherSessions: 2 })
    expect(plain(all.get('brom')?.origin.excerpt ?? [])).toBe('[Brom] part.')
  })

  it('Même séance, deux fichiers: the report before the preparation, counted once', () => {
    const all = appearancesOf(prep('02 - B', '# P\n## S\n[[Brom]] arrive.'), report('02 - B', '# CR\n[[Brom]] est parti.'))
    expect(all.get('brom')?.origin).toMatchObject({ sessionNumber: 2, file: 'report', otherSessions: 0 })
    expect(plain(all.get('brom')?.origin.excerpt ?? [])).toBe('[Brom] est parti.')
  })

  it('in a file, the first mention in reading order: preamble, list item, table row, scene title', () => {
    expect(plain(appearancesOf(prep('01 - A', 'Avant [[Brom]].\n# P\n## S\n[[Brom]] après.')).get('brom')?.origin.excerpt ?? [])).toBe('Avant [Brom].')
    expect(plain(appearancesOf(prep('01 - A', '# P\n## S\n- un\n- deux [[Brom]]\n')).get('brom')?.origin.excerpt ?? [])).toBe('deux [Brom]')
    expect(plain(appearancesOf(prep('01 - A', '# P\n## S\n| a | b |\n|---|---|\n| Qui | [[Brom]] |\n')).get('brom')?.origin.excerpt ?? [])).toBe('Qui · [Brom]')
    expect(plain(appearancesOf(prep('01 - A', '# P\n## Chez [[Brom]]\nRien.')).get('brom')?.origin.excerpt ?? [])).toBe('Chez [Brom]')
    expect(plain(appearancesOf(prep('01 - A', '# Le port de [[Brom]]\n## S\nRien.')).get('brom')?.origin.excerpt ?? [])).toBe('Le port de [Brom]')
  })

  it('a link with an alias marks the alias; accents and case do not count', () => {
    const all = appearancesOf(prep('01 - A', "# P\n## S\nVoir [[Aventures/Port Ulysse/Lieux/Quai Nord|l'ÉCLUSE]] et [[quarnelle]], puis QUARNELLE."))
    expect(plain(all.get('quai nord')?.origin.excerpt ?? [])).toBe("Voir [l'ÉCLUSE] et quarnelle, puis QUARNELLE.")
    expect(plain(all.get('quarnelle')?.origin.excerpt ?? [])).toBe("Voir l'ÉCLUSE et [quarnelle], puis QUARNELLE.")
  })

  it('PNJ d’une autre séance: kind PNJ, the first line of the callout, its most recent content', () => {
    const all = appearancesOf(
      prep('01 - A', '# P\n## S\n> [!pnj] Mère Ortie\n> Vieille herboriste.'),
      report('02 - B', '# CR\n> [!pnj] Mère Ortie\n> Herboriste de Combe-Grise.\n> Elle soigne.'),
      prep('03 - C', '# P\n## S\nRien.'),
    )
    const ortie = all.get('mere ortie')
    expect(ortie).toMatchObject({ name: 'Mère Ortie', kind: 'npc', hasSheet: false })
    expect(ortie?.origin).toMatchObject({ sessionNumber: 2, sessionTitle: 'B', file: 'report', otherSessions: 1 })
    expect(plain(ortie?.origin.excerpt ?? [])).toBe('Herboriste de Combe-Grise.')
    expect(ortie?.blocks).toHaveLength(1)
  })

  it('a link in a recent session, a pnj callout in an older one: kind and name of the callout', () => {
    const all = appearancesOf(prep('01 - A', '# P\n## S\n> [!pnj] Mère Ortie\n> Herboriste.'), prep('02 - B', '# P\n## S\nChez [[mere ortie]].'))
    expect(all.get('mere ortie')).toMatchObject({ name: 'Mère Ortie', kind: 'npc' })
    expect(all.get('mere ortie')?.origin).toMatchObject({ sessionNumber: 2, otherSessions: 1 })
  })

  it('Fiche: origin the sheet, its summary; else the first line of its body', () => {
    const all = appearancesOf(prep('01 - A', '# P\n## S\n[[Héloïse Brume]] prie.'))
    expect(all.get('heloise brume')).toMatchObject({ name: 'Héloïse Brume', kind: 'pc', hasSheet: true })
    expect(all.get('heloise brume')?.origin).toEqual({ type: 'sheet', excerpt: [{ text: 'Prêtresse humaine.' }] })
    expect(plain(all.get('le phare')?.origin.excerpt ?? [])).toBe('Tour blanche sur la jetée.')
  })

  it('Extrait vide: a sheet without summary nor body, an empty pnj callout give the origin only', () => {
    const all = appearancesOf(prep('01 - A', '# P\n## S\n> [!pnj] Brom\n'))
    expect(all.get('muet')?.origin).toEqual({ type: 'sheet', excerpt: [] })
    expect(all.get('brom')?.origin).toMatchObject({ type: 'session', sessionNumber: 1, excerpt: [] })
  })

  it('Lien exclu: session file, rule of the Grimoire, attachment, path into Grimoire give nothing', () => {
    const all = appearancesOf(prep('01 - A', '# P\n## S\n[[Préparation]] [[Repos]] [[carte.png]] [[Grimoire/Brom]]'))
    expect([...all.keys()].sort()).toEqual(['heloise brume', 'le phare', 'muet'])
  })
})

describe('excerpt', () => {
  it('keeps a long text on one line, at most 160 characters around the name, cut at whole words', () => {
    const before = 'mot '.repeat(60)
    const after = ' fin'.repeat(60)
    const parts = excerpt(`${before}\nla dame Ortie passe${after}`, ['Ortie'])
    const text = parts.map((p) => p.text).join('')
    expect(text.length).toBeLessThanOrEqual(MAX_EXCERPT_LENGTH)
    expect(text.startsWith('…')).toBe(true)
    expect(text.endsWith('…')).toBe(true)
    expect(text).not.toContain('\n')
    expect(parts.find((p) => p.name)?.text).toBe('Ortie')
    // Whole words at both ends.
    expect(text).toMatch(/^…mot /)
    expect(text).toMatch(/ fin…$/)
  })

  it('is empty for a blank text, unmarked when the name is not in it', () => {
    expect(excerpt('  \n ', ['Brom'])).toEqual([])
    expect(excerpt('Herboriste.', ['Ortie'])).toEqual([{ text: 'Herboriste.' }])
  })
})

describe('entityCards with the appearances of the adventure', () => {
  const model = buildVaultModel([
    ...BASE,
    prep('01 - A', '# P\n## S\n[[Héloïse Brume]] arrive. [[Repos]]'),
    report('02 - B', '# CR\n> [!pnj] Repos\n> Un aubergiste.\n\n> [!pnj] Mère Ortie\n> Herboriste.'),
  ])
  const session = model.sessions[0]
  const { cards, resolve } = entityCards(model, session, undefined, adventureAppearances(model))

  it('Entrée sur une autre séance: a card for the name of another session, its callout, origin and no scene', () => {
    expect(cards.get('mere ortie')).toMatchObject({ name: 'Mère Ortie', kind: 'npc', hasSheet: false, meta: [], sceneTitles: [] })
    expect(cards.get('mere ortie')?.blocks).toHaveLength(1)
    expect(cards.get('mere ortie')?.origin).toMatchObject({ type: 'session', sessionNumber: 2, file: 'report' })
    expect(cards.get('heloise brume')?.origin).toMatchObject({ type: 'sheet' })
  })

  it('the links of the session text resolve as before: a rule stays inert', () => {
    expect(resolve('Repos')).toBeNull()
    expect(resolve('Mère Ortie')).toBeNull()
    expect(resolve('Héloïse Brume')).toBe('heloise brume')
  })
})

describe('excerpts show a wikilink as read, everywhere (story 2.5, review)', () => {
  const PATH = 'Aventures/Port Ulysse/Lieux/Quai Nord'

  it('a path link in a part title shows its name, marked', () => {
    const all = appearancesOf(prep('01 - A', `# Le port de [[${PATH}]]\n## S\nRien.`))
    expect(plain(all.get('quai nord')?.origin.excerpt ?? [])).toBe('Le port de [Quai Nord]')
  })

  it('a path link in a scene title shows its name, marked', () => {
    const all = appearancesOf(prep('01 - A', `# P\n## Chez [[${PATH}]]\nRien.`))
    expect(plain(all.get('quai nord')?.origin.excerpt ?? [])).toBe('Chez [Quai Nord]')
  })

  it('a path link in the first line of a pnj callout shows its name', () => {
    const all = appearancesOf(prep('01 - A', `# P\n## S\n> [!pnj] Brom\n> Docker du [[${PATH}]].\n> Il boit.`))
    expect(plain(all.get('brom')?.origin.excerpt ?? [])).toBe('Docker du Quai Nord.')
  })

  it('a path link in the body of a sheet without summary shows its name', () => {
    const all = appearancesOf(file(`${A}/Lieux/La Halle.md`, `---\ntype: lieu\n---\n# La Halle\n\nPrès du [[${PATH}]].\n`))
    expect(plain(all.get('la halle')?.origin.excerpt ?? [])).toBe('Près du Quai Nord.')
  })

  it('a pnj callout that starts with a table: its first row, cells joined by « · »', () => {
    const all = appearancesOf(prep('01 - A', '# P\n## S\n> [!pnj] Brom\n> | FOR | DEX |\n> |---|---|\n> | 12 | 9 |\n'))
    expect(plain(all.get('brom')?.origin.excerpt ?? [])).toBe('FOR · DEX')
  })

  it('a sheet body that starts with a table: its first row, cells joined by « · »', () => {
    const all = appearancesOf(file(`${A}/Lieux/La Halle.md`, `---\ntype: lieu\n---\n# La Halle\n\n| Étal | [[${PATH}]] |\n|---|---|\n| a | b |\n`))
    expect(plain(all.get('la halle')?.origin.excerpt ?? [])).toBe('Étal · Quai Nord')
  })
})

describe('a name without sheet has the kind of the adventure in every session (story 2.5, review)', () => {
  const model = buildVaultModel([
    ...BASE,
    prep('01 - A', '# P\n## S\nChez [[Mère Ortie]].'),
    prep('02 - B', '# P\n## S\n> [!pnj] Mère Ortie\n> Herboriste.'),
  ])
  const appearances = adventureAppearances(model)
  const [first, second] = model.sessions
  const one = entityCards(model, first, undefined, appearances)
  const two = entityCards(model, second, undefined, appearances)

  it('the same kind and the same callout from both sessions; the panel and the links stay', () => {
    expect(one.cards.get('mere ortie')?.kind).toBe('npc')
    expect(two.cards.get('mere ortie')?.kind).toBe('npc')
    expect(one.cards.get('mere ortie')?.blocks).toEqual(two.cards.get('mere ortie')?.blocks)
    expect(one.cards.get('mere ortie')?.blocks).toHaveLength(1)
    expect(nameSearch(one.cards.values())('ortie')).toEqual(nameSearch(two.cards.values())('ortie'))
    expect(sessionEntities(model, first).groups.find((g) => g.kind === 'mentioned')?.entities.map((e) => e.key)).toEqual(['mere ortie'])
    expect(one.resolve('Mère Ortie')).toBe('mere ortie')
  })
})
