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
  it('accepts a signal and ignores it, as the local reader does', async () => {
    const { signal } = new AbortController()
    const writer = localVaultWriter(dir)
    const entry = await writer.createText(SESSION_01, 'Journal.md', 'a\n', { journalMark: true, signal })
    await writer.writeText(entry.id, 'b\n', { signal })
    const reader = localVaultReader(dir)
    expect(await reader.readText(entry.id, { signal })).toBe('b\n')
    expect((await reader.listChildren(SESSION_01, { signal })).some((e) => e.id === entry.id)).toBe(true)
  })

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

  it('keeps journal marks in memory, seen by the reader of the same root, and writes no extra file', async () => {
    const before = await readdir(dir, { recursive: true })
    const writer = localVaultWriter(dir)
    const created = await writer.createText(SESSION_01, 'Journal.md', 'texte\n', { journalMark: true })
    expect(created).toMatchObject({ name: 'Journal.md', journalMark: true })
    await writer.markJournal(`${SESSION_01}/Préparation.md`)
    const entries = await localVaultReader(dir).listChildren(SESSION_01)
    expect(entries.map((e) => [e.name, e.journalMark ?? false, typeof e.created])).toEqual([
      ['Journal.md', true, 'string'],
      ['Préparation.md', true, 'string'],
    ])
    expect(await readFile(join(dir, SESSION_01, 'Préparation.md'), 'utf8')).toContain('seance: "01"')
    expect((await readdir(dir, { recursive: true })).sort()).toEqual([...before, `${SESSION_01}/Journal.md`].sort())
    await expect(writer.markJournal(`${SESSION_01}/Absent.md`)).rejects.toMatchObject({ kind: 'not-found' })
    await expect(writer.markJournal(SESSION_01)).rejects.toMatchObject({ kind: 'not-found' })
    // Another root has its own marks.
    expect((await localVaultReader(FIXTURE).listChildren(SESSION_01)).some((e) => e.journalMark)).toBe(false)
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
