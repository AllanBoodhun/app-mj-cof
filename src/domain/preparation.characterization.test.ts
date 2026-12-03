import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { analyzePreparationWithOutline, analyzeSheet } from './preparation'

// Characterization of the analysis on the example vault: the snapshot was taken
// before the preparation modules were split, and must never change with them.

const adventure = fileURLToPath(new URL("../../fixtures/vault-exemple/Aventures/La Crypte d'Essai/", import.meta.url))

const markdownFiles = (folder: string): string[] =>
  readdirSync(join(adventure, folder))
    .filter((name) => name.endsWith('.md'))
    .sort()
    .map((name) => `${folder}/${name}`)

const sessionFiles = readdirSync(join(adventure, 'Séances'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort()
  .flatMap((session) =>
    ['Préparation.md', 'Compte-rendu.md']
      .map((name) => `Séances/${session}/${name}`)
      .filter((path) => readdirSync(join(adventure, 'Séances', session)).includes(path.split('/').pop() ?? '')),
  )

const sheetFiles = ['Personnages', 'Lieux', 'Factions'].flatMap(markdownFiles)

const read = (path: string) => readFileSync(join(adventure, path), 'utf8')

describe('characterization — preparations and session reports of the example vault', () => {
  it('finds the files', () => expect(sessionFiles.length).toBeGreaterThan(0))
  for (const path of sessionFiles) {
    it(path, () => expect(analyzePreparationWithOutline(read(path))).toMatchSnapshot(path))
  }
})

describe('characterization — sheets of the example vault', () => {
  it('finds the files', () => expect(sheetFiles.length).toBeGreaterThan(0))
  for (const path of sheetFiles) {
    it(path, () => expect(analyzeSheet(read(path))).toMatchSnapshot(path))
  }
})

describe('characterization — unreadable Markdown', () => {
  // A non-text input is read as empty text (structure diagnostics), not as « Analyse impossible »: accepted behaviour.
  it('returns an empty preparation and a diagnostic, without throwing', () => {
    expect(analyzePreparationWithOutline(42 as unknown as string)).toMatchSnapshot('non-text input')
  })
})
