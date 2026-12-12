import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LOCAL_ROOT_ID, localVaultReader } from './localVaultReader'
import { localVaultWriter } from './localVaultWriter'

const FIXTURE = fileURLToPath(new URL('../../../fixtures/vault-exemple', import.meta.url))
const SESSION_01 = "Aventures/La Crypte d'Essai/Séances/01 - L'arrivée"
let dir = ''

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'vault-writer-'))
  await cp(FIXTURE, dir, { recursive: true })
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('localVaultWriter', () => {
  it('creates a file in a folder, with the IDs of the local reader', async () => {
    const entry = await localVaultWriter(dir).createText(SESSION_01, 'Journal.md', 'texte\n')
    expect(entry).toMatchObject({ id: `${SESSION_01}/Journal.md`, name: 'Journal.md', isFolder: false })
    expect(await localVaultReader(dir).readText(entry.id)).toBe('texte\n')
    expect((await localVaultWriter(dir).createText(LOCAL_ROOT_ID, 'x.md', '')).id).toBe('x.md')
  })

  it('replaces the text of an existing file only', async () => {
    const writer = localVaultWriter(dir)
    await writer.writeText(`${SESSION_01}/Préparation.md`, 'nouveau')
    expect(await readFile(join(dir, SESSION_01, 'Préparation.md'), 'utf8')).toBe('nouveau')
    await expect(writer.writeText(`${SESSION_01}/Absent.md`, 'x')).rejects.toMatchObject({ kind: 'not-found' })
    await expect(writer.writeText(SESSION_01, 'x')).rejects.toMatchObject({ kind: 'not-found' })
  })

  it('never creates a folder, replaces a file or leaves the root', async () => {
    const writer = localVaultWriter(dir)
    await expect(writer.createText('Absent', 'Journal.md', 'x')).rejects.toMatchObject({ kind: 'not-found' })
    await expect(writer.createText(SESSION_01, 'a/b.md', 'x')).rejects.toMatchObject({ kind: 'forbidden' })
    await expect(writer.createText(SESSION_01, 'Préparation.md', 'x')).rejects.toMatchObject({ kind: 'forbidden' })
    await expect(writer.writeText('../outside.md', 'x')).rejects.toMatchObject({ kind: 'not-found' })
    await expect(writer.createText('..', 'outside.md', 'x')).rejects.toMatchObject({ kind: 'not-found' })
    expect(await readdir(join(dir, SESSION_01))).toEqual(['Préparation.md'])
  })
})
