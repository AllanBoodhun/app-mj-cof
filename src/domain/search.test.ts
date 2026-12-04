import { describe, expect, it } from 'vitest'
import type { EntityCard, EntityKind } from './entities'
import { entityKey } from './names'
import { MAX_NAME_HITS, nameSearch } from './search'

const card = (name: string, kind: EntityKind, key = entityKey(name)): EntityCard => ({
  key,
  name,
  kind,
  hasSheet: kind !== 'mentioned',
  meta: [],
  blocks: [],
  sceneTitles: [],
})

const CARDS = [
  card('Zéphine Cordelâche', 'npc'),
  card('Grimm Forgeval', 'npc'),
  card('Grimm le Jeune', 'pc'),
  card('Forge de Combe-Grise', 'place'),
  card('Héloïse Brume', 'pc'),
  card('Veilleurs gris', 'faction'),
  card('Val-Morne', 'mentioned'),
]

const search = nameSearch(CARDS)
const names = (query: string) => search(query).map((hit) => hit.name)

describe('nameSearch (story 2.4)', () => {
  it('Nom partiel: the start of a word finds the name, without accents nor case', () => {
    for (const query of ['zeph', 'ZÉPH', 'cordel', 'Zéphine']) {
      expect(search(query)).toEqual([{ key: 'zephine cordelache', name: 'Zéphine Cordelâche', kind: 'npc' }])
    }
  })

  it('only matches the start of a word, never its middle, and is not fuzzy', () => {
    expect(names('phine')).toEqual([])
    expect(names('zepx')).toEqual([])
  })

  it('Saisie vide ou espaces: no result', () => {
    expect(search('')).toEqual([])
    expect(search('  ')).toEqual([])
  })

  it('Aucun nom: no result', () => {
    expect(search('xyzzy')).toEqual([])
  })

  it('Plusieurs mots: only the names that have both word starts', () => {
    expect(names('grimm forg')).toEqual(['Grimm Forgeval'])
    expect(names('forg')).toEqual(expect.arrayContaining(['Grimm Forgeval', 'Forge de Combe-Grise']))
  })

  it('Nom cité sans fiche: found, kind « mentioned »', () => {
    expect(search('val')).toEqual([{ key: 'val-morne', name: 'Val-Morne', kind: 'mentioned' }])
    expect(names('morne')).toEqual(['Val-Morne'])
  })

  it('orders by score, then by name, then by key, the same on every call', () => {
    const twins = nameSearch([card('Grimm', 'npc', 'b'), card('Grimm', 'place', 'a'), card('Grimm', 'pc', 'c')])
    expect(twins('grimm').map((hit) => hit.key)).toEqual(['a', 'b', 'c'])
    const first = search('gri')
    expect(first.length).toBeGreaterThan(1)
    expect(search('gri')).toEqual(first)
    expect(nameSearch([...CARDS].reverse())('gri')).toEqual(first)
    for (let index = 1; index < first.length; index += 1) expect(first[index]).not.toEqual(first[index - 1])
  })

  it('an exact word ranks before a longer word that starts with it', () => {
    const hits = nameSearch([card('Grisâtre', 'place'), card('Gris', 'faction')])
    expect(hits('gris').map((hit) => hit.name)).toEqual(['Gris', 'Grisâtre'])
  })

  it(`gives at most ${MAX_NAME_HITS} results`, () => {
    const many = nameSearch(Array.from({ length: 30 }, (_, index) => card(`Rat ${String(index).padStart(2, '0')}`, 'mentioned')))
    const hits = many('rat')
    expect(hits).toHaveLength(MAX_NAME_HITS)
    expect(hits[0]?.name).toBe('Rat 00')
  })
})

describe('nameSearch: origin and excerpt (story 2.5)', () => {
  it('gives the origin of each card that has one, in the order of the score', () => {
    const ortie: EntityCard = {
      ...card('Mère Ortie', 'npc'),
      hasSheet: false,
      origin: { type: 'session', sessionNumber: 2, sessionTitle: 'La crypte', file: 'report', excerpt: [{ text: 'Herboriste.' }], otherSessions: 0 },
    }
    const helo: EntityCard = { ...card('Héloïse Brume', 'pc'), origin: { type: 'sheet', excerpt: [{ text: 'Prêtresse.' }] } }
    const search = nameSearch([ortie, helo, card('Ortiebourg', 'place')])
    expect(search('ortie')).toEqual([
      { key: 'mere ortie', name: 'Mère Ortie', kind: 'npc', origin: ortie.origin },
      { key: 'ortiebourg', name: 'Ortiebourg', kind: 'place' },
    ])
    expect(search('hélo')).toEqual([{ key: 'heloise brume', name: 'Héloïse Brume', kind: 'pc', origin: helo.origin }])
  })
})

describe('nameSearch: PNJ and sessions of a place (story 2.6)', () => {
  it('gives the place relations of a card that has them, and nothing else for the others', () => {
    const place = { npcs: [{ key: 'grimm forgeval', name: 'Grimm Forgeval' }], sessions: [{ number: 2, title: 'La crypte' }] }
    const combe: EntityCard = { ...card('Combe-Grise', 'place'), origin: { type: 'sheet', excerpt: [] }, place }
    const search = nameSearch([combe, card('Combe Haute', 'place')])
    expect(search('grise')).toEqual([{ key: 'combe-grise', name: 'Combe-Grise', kind: 'place', origin: combe.origin, place }])
    expect(search('haute')).toEqual([{ key: 'combe haute', name: 'Combe Haute', kind: 'place' }])
  })
})
