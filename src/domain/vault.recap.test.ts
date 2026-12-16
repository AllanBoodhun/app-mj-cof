import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { inlineText, type Block } from './preparation'
import { buildVaultModel, type VaultFile } from './vault'

const VAULT = fileURLToPath(new URL('../../fixtures/vault-exemple', import.meta.url))
const exampleFiles = (): VaultFile[] =>
  readdirSync(VAULT, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const path = join(entry.parentPath, entry.name)
      return { path: relative(VAULT, path).split('\\').join('/'), text: readFileSync(path, 'utf8') }
    })

const text = (blocks: Block[]): string[] =>
  blocks.flatMap((block) => {
    if (block.type === 'paragraph' || block.type === 'subheading') return [inlineText(block.children)]
    if (block.type === 'list') return block.items.flatMap((item) => text(item.blocks))
    return [block.type]
  })

const A = 'Aventures/La Crypte'

describe('buildVaultModel: recap of Aventure.md (story 3.8)', () => {
  it('Vault d’exemple: reads « Dernier événement » and « Fils en suspens »', () => {
    const { recap } = buildVaultModel(exampleFiles())
    expect(text(recap?.lastEvent ?? [])).toEqual(['Le groupe a forcé la porte de la crypte et rencontré le Gardien de cendre.'])
    expect(text(recap?.threads ?? [])).toEqual([
      'Qui a payé Grimm Forgeval pour fabriquer la clé ?',
      'Les Veilleurs gris surveillent-ils encore le village ?',
    ])
  })

  it('Aventure.md absent: both sections empty', () => {
    const model = buildVaultModel([{ path: `${A}/Séances/01 - Un/Préparation.md`, text: '# P' }])
    expect(model.recap).toEqual({ lastEvent: [], threads: [] })
  })

  it('only reads the Aventure.md of the adventure folder', () => {
    const model = buildVaultModel([
      { path: `${A}/Aventure.md`, text: '## Fils en suspens\n\n- vrai' },
      { path: `${A}/Lieux/Aventure.md`, text: '## Fils en suspens\n\n- faux' },
    ])
    expect(text(model.recap?.threads ?? [])).toEqual(['vrai'])
  })
})
