import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { SESSION_CARD_PREFIX, sessionCards, sessionQueryNumber, sessionSearch } from './sessionSearch'
import { buildVaultModel, type VaultFile } from './vault'

const VAULT = fileURLToPath(new URL('../../fixtures/vault-exemple', import.meta.url))
const exampleFiles = (): VaultFile[] =>
  readdirSync(VAULT, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const path = join(entry.parentPath, entry.name)
      return { path: relative(VAULT, path).split('\\').join('/'), text: readFileSync(path, 'utf8') }
    })

const A = 'Aventures/Port Ulysse'
const file = (path: string, text = ''): VaultFile => ({ path, text })
const prep = (folder: string, text: string) => file(`${A}/Séances/${folder}/Préparation.md`, text)
const report = (folder: string, text: string) => file(`${A}/Séances/${folder}/Compte-rendu.md`, text)
const BASE = [
  file(`${A}/Aventure.md`, '---\ntype: aventure\n---'),
  file(`${A}/Personnages/Héloïse Brume.md`, '---\ntype: personnage\nrole: pj\n---\n# Héloïse Brume\n'),
  file(`${A}/Lieux/Le Phare.md`, '---\ntype: lieu\n---\n# Le Phare\n'),
]
const searchIn = (...files: VaultFile[]) => sessionSearch(sessionCards(buildVaultModel([...BASE, ...files])))
/** Names of each group of a hit, by kind. */
const namesOf = (groups: { kind: string; entities: { name: string }[] }[]) => groups.map(({ kind, entities }) => [kind, entities.map((e) => e.name)])

describe('sessionQueryNumber (story 2.7)', () => {
  it('Variantes: séance, accents and case ignored, spaces or not, leading zeros ignored', () => {
    for (const query of ['séance 2', 'seance 02', 'Séance2', 'SÉANCE 2', '  séance   002 ']) expect(sessionQueryNumber(query)).toBe(2)
  })

  it('Pas un nombre: no number', () => {
    for (const query of ['séance', 'séance deux', 'séance 2b', 'la séance 2', 'séances 2', '2', 'séance -2', 'séance 2.5']) {
      expect(sessionQueryNumber(query)).toBeNull()
    }
  })
})

describe('sessionSearch on the example vault (story 2.7)', () => {
  const search = sessionSearch(sessionCards(buildVaultModel(exampleFiles())))

  it('Réunion: session 02 holds the names of its preparation and Mère Ortie of its report, without PJ', () => {
    const [hit, ...rest] = search('séance 2')
    expect(rest).toEqual([])
    expect(hit).toMatchObject({ kind: 'session', key: `${SESSION_CARD_PREFIX}02 - La crypte`, number: 2, title: 'La crypte' })
    expect(namesOf(hit.groups)).toEqual([
      ['npc', ['Gardien de cendre', 'Grimm Forgeval', 'Mère Ortie']],
      ['place', ['Combe-Grise', 'Crypte oubliée']],
      ['faction', ['Veilleurs gris']],
      ['mentioned', ['Plan du cimetière', 'Rat géant', 'Val-Morne']],
    ])
  })

  it('Inconnue and Pas un nombre: no session', () => {
    expect(search('séance 99')).toEqual([])
    expect(search('séance')).toEqual([])
    expect(search('crypte')).toEqual([])
  })
})

describe('sessionSearch on test files (story 2.7)', () => {
  it('Même numéro: both sessions, in the order of the folders', () => {
    const search = searchIn(prep('02 - B', '# P\n## S\n[[Le Phare]]\n'), prep('02 - A', '# P\n## S\n'), prep('03 - C', '# P\n'))
    expect(search('séance 2').map((hit) => hit.title)).toEqual(['A', 'B'])
  })

  it('Compte-rendu seul: found, with the names of its report', () => {
    const search = searchIn(report('04 - Le retour', '> [!pnj] Zéphine\n> Marchande.\n\n[[Le Phare]] et [[Val-Morne]].\n'))
    const [hit] = search('séance 4')
    expect(hit).toMatchObject({ number: 4, title: 'Le retour' })
    expect(namesOf(hit.groups)).toEqual([
      ['npc', ['Zéphine']],
      ['place', ['Le Phare']],
      ['mentioned', ['Val-Morne']],
    ])
  })

  it('Sans PJ and Vide: a session that only cites a PJ has no group', () => {
    const [hit] = searchIn(prep('05 - Calme', '# P\n## S\n[[Héloïse Brume]]\n'))('séance 5')
    expect(hit.groups).toEqual([])
  })
})
