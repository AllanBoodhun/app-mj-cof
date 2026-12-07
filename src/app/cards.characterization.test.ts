import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { createMemoryFileCache } from '../adapters/memory/memoryFileCache'
import { createMemoryLocalState } from '../adapters/memory/memoryLocalState'
import { createCurrentSession } from './currentSession'
import { snapshotFromCache, type OpenedPreparation } from './snapshot'

// Characterization of the cards the panel opens and of their excerpts: the snapshot was taken
// before the excerpt reused the text of the preparation and the card keys followed one rule,
// and must never change with them.

const VAULT = fileURLToPath(new URL('../../fixtures/vault-exemple', import.meta.url))

const filesUnder = (dir: string): { path: string; text: string }[] =>
  readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((entry) => {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) return filesUnder(full)
      return entry.name.endsWith('.md') ? [{ path: relative(VAULT, full), text: readFileSync(full, 'utf8') }] : []
    })

/** The preparation the app opens over `files`, all in memory: session `number`, else the one it proposes. */
async function openedOver(files: { path: string; text: string }[], number?: number): Promise<OpenedPreparation> {
  const cache = createMemoryFileCache(files.map((f, index) => ({ id: String(index), ...f })))
  const current = createCurrentSession({ state: createMemoryLocalState(), leads: () => true })
  let { preparation } = await snapshotFromCache(cache, current, false)
  if (number !== undefined && current.choose(number)) ({ preparation } = await snapshotFromCache(cache, current, true))
  if (!preparation) throw new Error('no preparation')
  return preparation
}

/** Every card the panel can open, by kind, in the order of their tables, with the summaries of the session panel. */
const cardsOf = (opened: OpenedPreparation) => ({
  entities: [...opened.cards.values()],
  sessions: [...opened.sessionCards.values()],
  rules: [...opened.ruleCards.values()],
  summaries: opened.entities.groups.flatMap((group) => group.entities.map(({ key, summary }) => ({ key, summary }))),
})

describe('characterization — the cards of the example vault', () => {
  for (const number of [undefined, 1, 2]) {
    it(`session ${number ?? 'proposed'}`, async () => {
      const opened = await openedOver(filesUnder(VAULT), number)
      expect(cardsOf(opened)).toMatchSnapshot()
    })
  }
})

const file = (path: string, text = '') => ({ path, text })
const IN_MEMORY = [
  file('Aventures/A/Aventure.md', '---\ntype: aventure\n---'),
  file(
    'Aventures/A/Séances/01 - Une/Préparation.md',
    [
      '---\ntype: preparation\nseance: "01"\n---',
      '# Vers [[Lieux/Combe-Grise]]',
      '## À [[Lieux/Moulin|la meule]]',
      'On va à [[Lieux/Combe-Grise|la combe]] puis à [[Lieux/Combe-Grise]], où rôde [[Rat géant]].',
      '',
      '| Qui | Où |',
      '| --- | --- |',
      '| [[Tobias\\|le meunier]] | [[Lieux/Moulin]] |',
      '',
      '> [!pnj] Mère Ortie',
      '> | Âge | Humeur |',
      '> | --- | --- |',
      '> | 80 | [[Rat géant\\|grognon]] |',
      '>',
      '> Vit à [[Lieux/Combe-Grise|la combe]], près de [[Lieux/Moulin]].',
      '',
      '> [!pnj] Pied-Gris',
      '> | [[Lieux/Combe-Grise]] | **garde** |',
      '> | --- | --- |',
      '> | *veille* | [[Tobias\\|meunier]] |',
    ].join('\n'),
  ),
  file(
    'Aventures/A/Séances/02 - Deux/Préparation.md',
    '---\ntype: preparation\nseance: "02"\n---\n# Q\n## R\n- [[Mère Ortie|la vieille]] revoit [[Pied-Gris]] et [[Personnages/Tobias]].\n\n| [[Rat géant]] | mord |\n| --- | --- |',
  ),
  file('Aventures/A/Lieux/Combe-Grise.md', '---\ntype: lieu\n---\n# Combe-Grise\n\n| Habitants | Chef |\n| --- | --- |\n| [[Personnages/Tobias\\|meunier]] | [[Mère Ortie]] |\n\nUn village.'),
  file('Aventures/A/Lieux/Moulin.md', '---\ntype: lieu\n---\n# Moulin\n\nAu bord de [[Lieux/Combe-Grise]], tenu par [[Tobias|le meunier]].'),
  file('Aventures/A/Personnages/Tobias.md', '---\ntype: pnj\nlieu: "[[Lieux/Moulin]]"\n---\n# Tobias\n\n- Meunier de [[Lieux/Combe-Grise|la combe]], `farine` et **grain**.'),
  file('Grimoire/Repos.md', '---\ntype: regle\nmots_cles: [récupération]\nsource: "COF"\n---\n# Repos\n\n| Durée | [[Grimoire/Récupération\\|Effet]] |\n| --- | --- |\n| Court | 1 [[DV]] |\n\nUn repos rend des PV.'),
  file('Grimoire/Attaque.md', '---\ntype: regle\nmots_cles: [assaut]\n---\n# Attaque\n\nÀ [[Lieux/Combe-Grise]], après un [[Grimoire/Repos|bon repos]] :\nune ligne de plus.'),
]

describe('characterization — links and tables (rules and sheets in memory)', () => {
  for (const number of [1, 2]) {
    it(`cards of session ${number}`, async () => {
      expect(cardsOf(await openedOver(IN_MEMORY, number))).toMatchSnapshot()
    })
  }

  for (const query of ['repos', 'attaque', 'combe', 'moulin', 'tobias', 'ortie', 'pied', 'rat', 'séance 1', 'séance 2']) {
    it(`« ${query} »`, async () => {
      expect((await openedOver(IN_MEMORY, 2)).search(query)).toMatchSnapshot()
    })
  }
})
