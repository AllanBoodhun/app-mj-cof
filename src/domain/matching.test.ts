import { describe, expect, it } from 'vitest'
import type { EntityCard } from './entities'
import { MAX_HITS } from './matching'
import { entityKey } from './names'
import { ruleSearch } from './ruleSearch'
import { nameSearch } from './search'
import { buildVaultModel } from './vault'

// One search setting for names and rules: the same titles, searched as names and as rules,
// match the same queries, tie the same way at equal score and stop at the same cap.

const npc = (name: string): EntityCard => ({ key: entityKey(name), name, kind: 'npc', hasSheet: true, meta: [], blocks: [], sceneTitles: [] })
const asRules = (titles: readonly string[]) =>
  ruleSearch(
    buildVaultModel([
      { path: 'Aventures/A/Aventure.md', text: '' },
      ...titles.map((title) => ({ path: `Grimoire/${title}.md`, text: `---\ntype: regle\nmots_cles: []\n---\n# ${title}` })),
    ]).rules,
  )
const both = (titles: readonly string[]) => {
  const names = nameSearch(titles.map(npc))
  const rules = asRules(titles)
  return {
    names: (query: string) => names(query).map((hit) => hit.name),
    rules: (query: string) => rules(query).map((hit) => hit.name),
  }
}

const TITLES = ['Grimm Forgeval', 'Grimm le Jeune', 'Forge de Combe-Grise', 'Zéphine Cordelâche', 'Grisaille', 'Mère Ortie']
const QUERIES = ['gri', 'GRÎMM', 'grimm forge', '  grimm   forge  ', 'forge grimm', 'zeph cor', 'MÈRE', 'combe', 'xyz', '', '   ']

describe('matching: the same setting for names and rules', () => {
  const search = both(TITLES)
  it('the table finds titles, and not for every query', () => {
    expect(search.names('gri')).toHaveLength(4)
    expect(search.names('grimm forge')).toEqual(['Grimm Forgeval'])
    expect(search.names('zeph cor')).toEqual(['Zéphine Cordelâche'])
    expect(search.names('xyz')).toEqual([])
  })
  for (const query of QUERIES) {
    it(`« ${query} » matches the same titles`, () => {
      expect(search.rules(query).toSorted()).toEqual(search.names(query).toSorted())
    })
  }

  it(`ties by name (fr) then key at equal score, and stops at ${MAX_HITS}`, () => {
    const titles = Array.from({ length: 30 }, (_, index) => `Rat ${String(29 - index).padStart(2, '0')}`)
    const search = both(titles)
    const expected = Array.from({ length: MAX_HITS }, (_, index) => `Rat ${String(index).padStart(2, '0')}`)
    expect(search.names('rat')).toEqual(expected)
    expect(search.rules('rat')).toEqual(expected)
  })
})
