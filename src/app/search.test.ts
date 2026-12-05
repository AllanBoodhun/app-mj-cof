import { describe, expect, it } from 'vitest'
import { createMemoryFileCache } from '../adapters/memory/memoryFileCache'
import { createMemoryLocalState } from '../adapters/memory/memoryLocalState'
import { createCurrentSession } from './currentSession'
import { snapshotFromCache } from './snapshot'

const file = (path: string, text = '') => ({ path, text })
const adventure = (name: string, prep: string) => [
  file(`Aventures/${name}/Aventure.md`, '---\ntype: aventure\n---'),
  file(`Aventures/${name}/Séances/01 - Une/Préparation.md`, `---\ntype: preparation\nseance: "01"\n---\n# P\n## S\n${prep}`),
]
const rule = (name: string, keywords: string, source = 'COF p. 221') =>
  file(`Grimoire/${name}.md`, `---\ntype: regle\nmots_cles: [${keywords}]\nsource: "${source}"\n---\n# ${name}\n\nPremière ligne de ${name}.`)
const GRIMOIRE = [
  rule('Repos', 'repos, récupération'),
  rule('Tests opposés', 'opposition'),
  rule('Bandits', 'brigands'),
  file('Grimoire/Note.md', '---\ntype: note\n---\n# Note'),
]

/** The preparation the app opens over `files`, all in memory. */
async function openedOver(files: { path: string; text: string }[]) {
  const cache = createMemoryFileCache(files.map((f, index) => ({ id: String(index), ...f })))
  const current = createCurrentSession({ state: createMemoryLocalState(), leads: () => true })
  const { preparation } = await snapshotFromCache(cache, current, false)
  if (!preparation) throw new Error('no preparation')
  return preparation
}

const shown = (hits: { kind: string; name?: string }[]) => hits.map((hit) => `${hit.kind}:${hit.name ?? ''}`)

describe('adventureSearch: rules of the grimoire (story 2.9)', () => {
  it('an exact rule comes before the names; a rule found by the start of a word, after the sessions', async () => {
    const opened = await openedOver([
      ...adventure('A', 'On croise [[Repose-Tête]] et [[Opposant]].'),
      file('Aventures/A/Séances/02 - Deux/Préparation.md', '# Q'),
      ...GRIMOIRE,
    ])
    expect(shown(opened.search('repos'))).toEqual(['rule:Repos', 'mentioned:Repose-Tête'])
    expect(shown(opened.search('oppos'))).toEqual(['mentioned:Opposant', 'rule:Tests opposés'])
    expect(shown(opened.search('opposition'))).toEqual(['rule:Tests opposés'])
    expect(opened.search('rep').at(-1)).toMatchObject({ kind: 'rule', name: 'Repos', source: 'COF p. 221', excerpt: 'Première ligne de Repos.', exact: false })
    expect(opened.search('note')).toEqual([])
  })

  it('Deux aventures: the same grimoire gives the same rule first, and the same card', async () => {
    const a = await openedOver([...adventure('A', 'Texte.'), ...GRIMOIRE])
    const b = await openedOver([...adventure('B', 'Autre texte.'), ...GRIMOIRE])
    expect(a.search('repos')[0]).toEqual(b.search('repos')[0])
    expect(a.ruleCards).toEqual(b.ruleCards)
  })

  it('a link opens a rule when it opens no entity card; a file of Grimoire/ without `type: regle` stays text', async () => {
    const opened = await openedOver([...adventure('A', 'Voir [[Repos]], [[Grimoire/Tests opposés]] et [[Note]].'), ...GRIMOIRE])
    const repos = opened.resolveLink('Repos')
    expect(repos).not.toBeNull()
    expect(opened.ruleCards.get(repos ?? '')).toMatchObject({ name: 'Repos', source: 'COF p. 221' })
    expect(opened.ruleCards.get(opened.resolveLink('Grimoire/Tests opposés') ?? '')?.name).toBe('Tests opposés')
    expect(opened.resolveLink('Note')).toBeNull()
    expect(opened.resolveLink('Grimoire/Note')).toBeNull()
    // A rule enters no group of the session panel.
    expect(opened.entities.groups.flatMap((group) => group.entities.map((entity) => entity.name))).toEqual([])
  })

  it('Homonyme: [[Bandits]] opens the sheet of the adventure; Ctrl+K shows both', async () => {
    const opened = await openedOver([
      ...adventure('A', 'Les [[Bandits]] attaquent.'),
      file('Aventures/A/Factions/Bandits.md', '---\ntype: faction\n---\n# Bandits'),
      ...GRIMOIRE,
    ])
    expect(opened.resolveLink('Bandits')).toBe('bandits')
    expect(opened.resolveLink('Grimoire/Bandits')).toBe([...opened.ruleCards.keys()].find((key) => opened.ruleCards.get(key)?.name === 'Bandits'))
    expect(shown(opened.search('bandits'))).toEqual(['rule:Bandits', 'faction:Bandits'])
  })

  it('Rafraîchissement: a keyword added is found by the next snapshot', async () => {
    const before = await openedOver([...adventure('A', 'Texte.'), ...GRIMOIRE])
    expect(before.search('dodo')).toEqual([])
    const edited = GRIMOIRE.map((f) => (f.path === 'Grimoire/Repos.md' ? rule('Repos', 'repos, dodo') : f))
    const after = await openedOver([...adventure('A', 'Texte.'), ...edited])
    expect(shown(after.search('dodo'))).toEqual(['rule:Repos'])
  })
})
