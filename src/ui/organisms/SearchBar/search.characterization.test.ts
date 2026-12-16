import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { createMemoryFileCache } from '../../../adapters/memory/memoryFileCache'
import { createMemoryLocalState } from '../../../adapters/memory/memoryLocalState'
import { createCurrentSession } from '../../../app/currentSession'
import type { OpenedPreparation } from '../../../app/snapshot'
import { snapshotFromCache } from '../../../app/snapshot'
import { groupHits } from './searchGroups'

// Characterization of the Ctrl+K search: the snapshot was taken before the search settings
// were shared and the display order moved to the application, and must never change with them.

const VAULT = fileURLToPath(new URL('../../../../fixtures/vault-exemple', import.meta.url))

const filesUnder = (dir: string): { path: string; text: string }[] =>
  readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((entry) => {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) return filesUnder(full)
      return entry.name.endsWith('.md') ? [{ path: relative(VAULT, full), text: readFileSync(full, 'utf8') }] : []
    })

async function openedOver(files: { path: string; text: string }[]): Promise<OpenedPreparation> {
  const cache = createMemoryFileCache(files.map((f, index) => ({ id: String(index), ...f })))
  const current = createCurrentSession({ state: createMemoryLocalState(), leads: () => true })
  const { preparation } = await snapshotFromCache(cache, current, false)
  if (!preparation) throw new Error('no preparation')
  return preparation
}

/**
 * The groups the search bar shows for `query`, in their order, each with its results in full and in order.
 * Not the flat order of `search`: only what the bar shows must stay the same.
 */
const searched = (opened: OpenedPreparation, query: string) => {
  // The notes (story 3.7) came after the snapshot: the groups it holds must not change with them.
  const groups = groupHits(opened.search(query)).filter((group) => group.kind !== 'note')
  // Each kind comes in one run: never two groups with the same heading.
  expect(new Set(groups.map((group) => group.kind)).size).toBe(groups.length)
  return groups
}

const QUERIES = ['zeph', 'ZÉPH', 'hélo', 'cor zep', 'combe', 'mère ortie', 'séance 2', 'seance02', 'attaque surprise', 'surprise', 'att', 'xyzzy', '', '   ',
  // Real names of the example vault: accents, case, several words, several kinds in one search.
  'HÉLO', 'heloise brume', 'grimm forge', 'gard cen', 'veill', 'g']

describe('characterization — Ctrl+K search over the example vault', () => {
  for (const query of QUERIES) {
    it(`« ${query} »`, async () => {
      const opened = await openedOver(filesUnder(VAULT))
      expect(searched(opened, query)).toMatchSnapshot(query)
    })
  }

  it('« xyzzy » and an empty query find nothing', async () => {
    const opened = await openedOver(filesUnder(VAULT))
    expect(opened.search('xyzzy')).toEqual([])
    expect(opened.search('')).toEqual([])
  })
})

const file = (path: string, text = '') => ({ path, text })
const rule = (name: string, keywords: string) =>
  file(`Grimoire/${name}.md`, `---\ntype: regle\nmots_cles: [${keywords}]\nsource: "COF"\n---\n# ${name}\n\nTexte de ${name}.`)
const IN_MEMORY = [
  file('Aventures/A/Aventure.md', '---\ntype: aventure\n---'),
  file('Aventures/A/Séances/01 - Une/Préparation.md', '---\ntype: preparation\nseance: "01"\n---\n# P\n## S\nOn croise [[Repose-Tête]], [[Repos]] et [[Pause]] à [[Reposoir]].'),
  file('Aventures/A/Personnages/Reposé.md', '---\ntype: pnj\n---\n# Reposé'),
  file('Aventures/A/Lieux/Reposoir.md', '---\ntype: lieu\n---\n# Reposoir'),
  file('Aventures/A/Séances/02 - Deux/Préparation.md', '# Q'),
  rule('Repos', 'récupération'),
  rule('Repos long', 'nuit'),
  rule('Pause', 'repos court'),
]

describe('characterization — an exact rule comes first (rules in memory)', () => {
  for (const query of ['repos', 'Repos long', 'rep', 'repos court', 'pause', 'séance 1', 'récup']) {
    it(`« ${query} »`, async () => {
      const opened = await openedOver(IN_MEMORY)
      expect(searched(opened, query)).toMatchSnapshot(query)
    })
  }
})

const WITH_SESSION_RULE = [...IN_MEMORY, rule('Séance 1 bis', '')]

describe('characterization — no exact rule: Règles after Séances (rules in memory)', () => {
  it('« séance 1 »', async () => {
    const opened = await openedOver(WITH_SESSION_RULE)
    expect(searched(opened, 'séance 1')).toMatchSnapshot('séance 1')
  })
})
