import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { VaultError } from '../../ports'
import { LOCAL_ROOT_ID, localVaultReader } from './localVaultReader'

const VAULT = fileURLToPath(new URL('../../../fixtures/vault-exemple', import.meta.url))
const reader = localVaultReader(VAULT)

describe('localVaultReader', () => {
  it('lists the root of the example vault (AD-2)', async () => {
    const entries = await reader.listChildren(LOCAL_ROOT_ID)
    expect(entries).toEqual([
      { id: 'Aventures', name: 'Aventures', isFolder: true },
      {
        id: 'CLAUDE.md',
        name: 'CLAUDE.md',
        isFolder: false,
        checksum: expect.stringMatching(/^[0-9a-f]{32}$/),
        created: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
      },
      { id: 'Grimoire', name: 'Grimoire', isFolder: true },
    ])
  })

  it('uses paths relative to the root as IDs', async () => {
    const sessions = await reader.listChildren("Aventures/La Crypte d'Essai/Séances")
    expect(sessions.map((e) => e.id)).toEqual([
      "Aventures/La Crypte d'Essai/Séances/01 - L'arrivée",
      "Aventures/La Crypte d'Essai/Séances/02 - La crypte",
    ])
    const text = await reader.readText(`${sessions[1].id}/Préparation.md`)
    expect(text).toContain('seance: "02"')
  })

  it('throws a not-found VaultError for a missing path or a path outside the root', async () => {
    await expect(reader.listChildren('Absent')).rejects.toMatchObject({ kind: 'not-found' })
    await expect(reader.readText('Aventures/absent.md')).rejects.toBeInstanceOf(VaultError)
    await expect(reader.readText('../package.json')).rejects.toMatchObject({ kind: 'not-found' })
    await expect(reader.readText('/etc/hostname')).rejects.toMatchObject({ kind: 'not-found' })
  })
})
