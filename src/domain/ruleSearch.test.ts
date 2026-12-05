import { describe, expect, it } from 'vitest'
import { RULE_CARD_PREFIX, ruleCards, ruleLink, ruleSearch } from './ruleSearch'
import { buildVaultModel, type VaultFile } from './vault'

const file = (path: string, text = ''): VaultFile => ({ path, text })
const rule = (name: string, keywords: string, source: string | null, body = '') =>
  file(`Grimoire/${name}.md`, `---\ntype: regle\nmots_cles: [${keywords}]\n${source === null ? '' : `source: "${source}"\n`}---\n# ${name}\n\n${body}`)
const RULES = buildVaultModel([
  file('Aventures/A/Aventure.md'),
  rule('Repos', 'repos, récupération rapide, PV', 'COF p. 220-222', '## Récupération rapide — 30 min\n- Dépense 1 DR.'),
  rule('Magie', 'magie, sort, incantation', 'COF p. 227-229', 'Seules les capacités marquées * sont des sorts.'),
  rule('Guide', 'magie, aide', 'maison'),
  rule('Tests opposés', 'opposition, test opposé', 'COF p. 201-202', 'Le plus haut résultat gagne.'),
  rule('Mana', 'mana, PM', null, 'Il faut un sort pour avoir des PM.'),
  file('Grimoire/Note.md', '---\ntype: note\n---\n# Note\nrepos'),
]).rules

const search = ruleSearch(RULES)
const names = (query: string) => search(query).map((hit) => [hit.name, hit.exact])
const key = (name: string) => `${RULE_CARD_PREFIX}${name}`

describe('ruleSearch (story 2.9)', () => {
  it('Titre exact: « repos » gives Repos, exact, with its source and its first line of text', () => {
    expect(search('repos')).toEqual([
      { kind: 'rule', key: key('repos'), name: 'Repos', source: 'COF p. 220-222', excerpt: 'Récupération rapide — 30 min', exact: true },
    ])
  })

  it('Accents, casse: « RÉPOS », « Repos » and « repos » give the same', () => {
    expect(search('RÉPOS')).toEqual(search('repos'))
    expect(search('Repos')).toEqual(search('repos'))
  })

  it('Mot-clé exact: « opposition » gives Tests opposés, exact', () => {
    expect(names('opposition')).toEqual([['Tests opposés', true]])
  })

  it('Titre avant mot-clé: « magie » gives Magie (title) then Guide (keyword)', () => {
    expect(names('magie')).toEqual([
      ['Magie', true],
      ['Guide', true],
    ])
  })

  it('Début de mot: « rep » finds Repos, not exact; a multi-word keyword matches word by word', () => {
    expect(names('rep')).toEqual([['Repos', false]])
    expect(names('récupération rapide')).toEqual([['Repos', true]])
    expect(names('rapide')).toEqual([['Repos', false]])
  })

  it('never searches the text of a rule, nor a file of Grimoire/ without `type: regle`; a blank query finds nothing', () => {
    expect(names('sorts')).toEqual([])
    expect(names('gagne')).toEqual([])
    expect(names('note')).toEqual([])
    expect(names('  ')).toEqual([])
  })

  it('at equal rank, by title (`fr`)', () => {
    expect(names('m')).toEqual([
      ['Guide', false],
      ['Magie', false],
      ['Mana', false],
    ])
  })

  it('Source: absent gives no source; an empty sheet gives an empty excerpt', () => {
    expect(search('mana')[0]).toMatchObject({ name: 'Mana', excerpt: 'Il faut un sort pour avoir des PM.' })
    expect(search('mana')[0].source).toBeUndefined()
    expect(search('guide')[0]).toMatchObject({ source: 'maison', excerpt: '' })
  })
})

describe('ruleCards and ruleLink (story 2.9)', () => {
  const cards = ruleCards(RULES)

  it('gives a card per rule, under a key no entity has, with its title, source and text', () => {
    expect([...cards.keys()].sort()).toEqual([key('guide'), key('magie'), key('mana'), key('repos'), key('tests opposes')])
    expect(cards.get(key('repos'))).toMatchObject({ name: 'Repos', source: 'COF p. 220-222' })
    expect(cards.get(key('repos'))?.blocks.length).toBeGreaterThan(0)
  })

  it('a link opens the rule its last segment names, with or without Grimoire/; anything else is null', () => {
    expect(ruleLink(cards, 'Repos')).toBe(key('repos'))
    expect(ruleLink(cards, 'Grimoire/Repos')).toBe(key('repos'))
    expect(ruleLink(cards, 'grimoire/tests OPPOSES.md#Règle')).toBe(key('tests opposes'))
    for (const target of ['Note', 'Grimoire/Note', 'Repos.pdf', 'Inconnu', '']) expect(ruleLink(cards, target)).toBeNull()
  })
})
