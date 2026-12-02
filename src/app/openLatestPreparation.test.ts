import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { LOCAL_ROOT_ID, localVaultReader } from '../adapters/local/localVaultReader'
import { VaultError, type VaultEntry, type VaultReader } from '../ports'
import { openLatestPreparation } from './openLatestPreparation'

type Tree = { [name: string]: Tree | string }

const ROOT = 'rootFolderId0001'

/** In-memory vault: folders are objects, files are strings. IDs are paths. */
function fakeReader(tree: Tree): VaultReader {
  const nodes = new Map<string, Tree | string>([[ROOT, tree]])
  return {
    async listChildren(folderId) {
      const node = nodes.get(folderId)
      if (node === undefined) throw new VaultError('not-found')
      if (typeof node === 'string') return []
      return Object.entries(node).map(([name, child]): VaultEntry => {
        const id = `${folderId}/${name}`
        nodes.set(id, child)
        return { id, name, isFolder: typeof child !== 'string' }
      })
    },
    async readText(fileId) {
      const node = nodes.get(fileId)
      if (typeof node !== 'string') throw new VaultError('not-found')
      return node
    },
  }
}

describe('openLatestPreparation', () => {
  it('reads the preparation of the only session', async () => {
    const reader = fakeReader({
      Aventures: { Test: { Séances: { '01 - Test': { 'Préparation.md': '# P1\n## S1\n## S2' } } } },
    })
    const result = await openLatestPreparation(reader, ROOT)
    expect(result).toMatchObject({
      status: 'ok',
      preparation: {
        adventure: 'Test',
        sessionNumber: 1,
        sessionTitle: 'Test',
        outline: { parts: [{ title: 'P1', scenes: ['S1', 'S2'] }] },
      },
    })
  })

  it('takes the highest integer NN across sessions and adventures', async () => {
    const reader = fakeReader({
      Aventures: {
        A: { Séances: { '01 - a': { 'Préparation.md': '# A1' }, '02 - b': { 'Préparation.md': '# A2' } } },
        B: { Séances: { '10 - c': { 'Préparation.md': '# B10' }, Brouillon: {} } },
      },
    })
    const result = await openLatestPreparation(reader, `https://drive.google.com/drive/folders/${ROOT}`)
    expect(result.status === 'ok' && result.preparation.sessionFolder).toBe('10 - c')
  })

  it('skips the latest session folder when it has no preparation yet', async () => {
    const reader = fakeReader({
      Aventures: { A: { Séances: { '01 - a': { 'Préparation.md': '# A1' }, '02 - b': {} } } },
    })
    const result = await openLatestPreparation(reader, ROOT)
    expect(result.status === 'ok' && result.preparation.sessionNumber).toBe(1)
  })

  it('reports none when there is no preparation', async () => {
    expect(await openLatestPreparation(fakeReader({ Notes: {} }), ROOT)).toEqual({ status: 'none' })
    expect(
      await openLatestPreparation(fakeReader({ Aventures: { A: { Séances: { '01 - a': {} } } } }), ROOT),
    ).toEqual({ status: 'none' })
  })

  it('reports not-found for text that is neither an ID nor a folder URL', async () => {
    const result = await openLatestPreparation(fakeReader({}), 'mon dossier')
    expect(result).toEqual({ status: 'error', kind: 'not-found' })
  })

  it('turns adapter failures into typed states', async () => {
    const reader: VaultReader = {
      listChildren: async () => {
        throw new VaultError('auth-expired', 'Invalid Credentials')
      },
      readText: async () => '',
    }
    expect(await openLatestPreparation(reader, ROOT)).toEqual({
      status: 'error',
      kind: 'auth-expired',
      detail: 'Invalid Credentials',
    })
  })
})

describe('openLatestPreparation on the example vault', () => {
  it('opens session 02 and gives its scenes', async () => {
    const vault = fileURLToPath(new URL('../../fixtures/vault-exemple', import.meta.url))
    const result = await openLatestPreparation(localVaultReader(vault), LOCAL_ROOT_ID)
    expect(result).toEqual({
      status: 'ok',
      preparation: {
        adventure: "La Crypte d'Essai",
        sessionNumber: 2,
        sessionTitle: 'La crypte',
        sessionFolder: '02 - La crypte',
        outline: {
          parts: [
            { title: "L'approche", implicit: false, scenes: ['Le cimetière sous la lune', 'La porte scellée'] },
            { title: 'La crypte', implicit: false, scenes: ['La salle du gardien'] },
          ],
          diagnostics: [],
        },
      },
    })
  })
})
