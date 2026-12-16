import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { NOTE_CARD_PREFIX, noteCards, noteSearch } from './noteSearch'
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
const journal = (folder: string, ...lines: string[]) =>
  file(`${A}/Séances/${folder}/Journal.md`, `---\ntype: journal\n---\n\n${lines.join('\n')}\n`)
const line = (time: string, scene: string, text: string, id: string) => `- ${time} · ${scene} · ${text} ^${id}`
const BASE = [file(`${A}/Aventure.md`, '---\ntype: aventure\n---')]
const searchIn = (...files: VaultFile[]) => noteSearch(noteCards(buildVaultModel([...BASE, ...files])))
const texts = (hits: { text: string }[]) => hits.map((hit) => hit.text)

describe('noteSearch on the example vault (story 3.7)', () => {
  const search = noteSearch(noteCards(buildVaultModel(exampleFiles())))

  it('Texte: « fui » finds the note of session 02, 21:58', () => {
    expect(search('fui')).toEqual([
      {
        kind: 'note',
        key: `${NOTE_CARD_PREFIX}02 - La crypte/nk3fc77`,
        number: 2,
        title: 'La crypte',
        time: '21:58',
        scene: 'La salle du gardien',
        text: 'Le groupe fuit et barricade la porte.',
      },
    ])
  })

  it('Scène: « gard » finds the same note by its scene', () => {
    expect(search('gard').map((hit) => hit.key)).toEqual([`${NOTE_CARD_PREFIX}02 - La crypte/nk3fc77`])
  })

  it('Accents, casse: « GÉANTS » and « geants » find « Deux rats géants… »', () => {
    for (const query of ['GÉANTS', 'geants']) expect(texts(search(query))).toEqual(['Deux rats géants, vite réglés.'])
  })

  it('Marque, id: « regle » finds « réglés », never the marked note by its mark; the id is not searched', () => {
    expect(texts(search('regle'))).toEqual(['Deux rats géants, vite réglés.'])
    expect(search('nk3f')).toEqual([])
    expect(search('nk3fb02')).toEqual([])
  })

  it('the house-rule mark stays on the card', () => {
    expect(search('serrure')).toEqual([expect.objectContaining({ houseRule: true, scene: 'La porte scellée' })])
  })

  it('an empty or blank query finds nothing', () => {
    expect(search('')).toEqual([])
    expect(search('   ')).toEqual([])
  })
})

describe('noteSearch (story 3.7)', () => {
  it('Marque, id: « regle » and « nk3f » find no note', () => {
    const search = searchIn(journal('01 - Une', '- 21:12 · La porte · Lysandre crochète. #regle-maison ^nk3fb02'))
    expect(search('lysandre')).toEqual([expect.objectContaining({ houseRule: true })])
    expect(search('regle')).toEqual([])
    expect(search('maison')).toEqual([])
    expect(search('nk3f')).toEqual([])
  })

  it('Ligne illisible: a raw line of the journal is never a result', () => {
    const search = searchIn(journal('01 - Une', 'Pause gardien', line('20:00', 'Le hall', 'Rien ici.', 'na1')))
    expect(search('pause')).toEqual([])
    expect(search('gardien')).toEqual([])
    expect(texts(search('rien'))).toEqual(['Rien ici.'])
  })

  it('Hors scène: a note out of scene is found by « hors », like any scene', () => {
    const search = searchIn(journal('01 - Une', line('20:00', '(hors scène)', 'Pizza commandée.', 'na1')))
    expect(search('hors')).toEqual([expect.objectContaining({ scene: '(hors scène)', text: 'Pizza commandée.' })])
  })

  it('Ordre: highest session first, then the last line first; equal number, in the order of the folders', () => {
    const search = searchIn(
      journal('03 - Beta', line('22:00', 'S', 'note e', 'na5')),
      journal('02 - Deux', line('20:00', 'S', 'note a', 'na1'), line('20:10', 'S', 'note b', 'na2')),
      journal('03 - Alpha', line('19:00', 'S', 'note c', 'na3'), line('19:30', 'S', 'note d', 'na4')),
    )
    expect(texts(search('note'))).toEqual(['note d', 'note c', 'note e', 'note b', 'note a'])
  })

  it('a duplicated id in a journal gives one card, the first line', () => {
    const cards = noteCards(buildVaultModel([...BASE, journal('01 - Une', line('20:00', 'S', 'premier', 'na1'), line('20:05', 'S', 'second', 'na1'))]))
    expect([...cards.values()].map((card) => card.text)).toEqual(['premier'])
  })

  it('Plafond: 25 notes found give 20, the most recent', () => {
    const lines = Array.from({ length: 25 }, (_, index) => line('20:00', 'S', `trace ${index}`, `n${index.toString(36)}x`))
    const hits = searchIn(journal('01 - Une', ...lines))('trace')
    expect(hits).toHaveLength(20)
    expect(hits[0].text).toBe('trace 24')
    expect(hits.at(-1)?.text).toBe('trace 5')
  })

  it('Rafraîchissement: a line added, then a new model, is found by the next search', () => {
    const before = [line('20:00', 'S', 'Avant.', 'na1')]
    expect(searchIn(journal('01 - Une', ...before))('apres')).toEqual([])
    expect(texts(searchIn(journal('01 - Une', ...before, line('20:30', 'S', 'Après.', 'na2')))('apres'))).toEqual(['Après.'])
  })
})
