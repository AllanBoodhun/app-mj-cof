import { createHash } from 'node:crypto'
import { appendFile, cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { LOCAL_ROOT_ID, localVaultReader } from '../adapters/local/localVaultReader'
import { localVaultWriter } from '../adapters/local/localVaultWriter'
import { createMemoryFileCache } from '../adapters/memory/memoryFileCache'
import type { JournalLine } from '../domain/journal'
import { buildVaultModel, proposedSession } from '../domain/vault'
import { ADVENTURES_KEY, SCOPE_FOLDERS_KEY, SESSION_FOLDERS_KEY, SYNC_DIAGNOSTICS_KEY, VaultError, type FileCache, type VaultEntry, type VaultReader } from '../ports'
import { syncVault } from './syncVault'

const FIXTURE = fileURLToPath(new URL('../../fixtures/vault-exemple', import.meta.url))
const ADV = "Aventures/La Crypte d'Essai"

/** Records the files a reader is asked to read. */
function spy(reader: VaultReader) {
  const reads: string[] = []
  return {
    reads,
    reader: {
      listChildren: (id: string) => reader.listChildren(id),
      readText: (id: string) => {
        reads.push(id)
        return reader.readText(id)
      },
    } satisfies VaultReader,
  }
}

const md5 = (text: string) => createHash('md5').update(text).digest('hex')

/** In-memory Drive: folders are objects, files are `{id, text}` with a stable ID (a rename keeps it). */
type Node = { [name: string]: Node } | { id: string; text: string }
const isFile = (node: Node): node is { id: string; text: string } => typeof node.id === 'string' && 'text' in node

function memoryVault(tree: Node) {
  const vault = {
    tree,
    reader: {
      async listChildren(folderId) {
        const node = find(vault.tree, folderId)
        if (!node || isFile(node)) throw new VaultError('not-found')
        return Object.entries(node).map(([name, child]): VaultEntry => {
          if (isFile(child)) return { id: child.id, name, isFolder: false, checksum: md5(child.text) }
          return { id: `${folderId}/${name}`, name, isFolder: true }
        })
      },
      async readText(fileId) {
        const node = findFile(vault.tree, fileId)
        if (!node) throw new VaultError('not-found')
        return node.text
      },
    } satisfies VaultReader,
  }
  return vault
}

function find(tree: Node, folderId: string): Node | undefined {
  let node: Node | undefined = tree
  for (const name of folderId.split('/').slice(1)) node = node && !isFile(node) ? node[name] : undefined
  return node
}

function findFile(node: Node, id: string): { id: string; text: string } | undefined {
  if (isFile(node)) return node.id === id ? node : undefined
  for (const child of Object.values(node)) {
    const found = findFile(child, id)
    if (found) return found
  }
  return undefined
}

const ROOT = 'root'

/** The folder at the given names, for editing the in-memory vault between two syncs. */
function folderAt(tree: Node, ...names: string[]): Record<string, Node> {
  const node = find(tree, [ROOT, ...names].join('/'))
  if (!node || isFile(node)) throw new Error(`no folder ${names.join('/')}`)
  return node
}
const f = (id: string, text: string) => ({ id, text })

async function modelOf(cache: FileCache) {
  return buildVaultModel(await cache.list())
}

describe('syncVault on the example vault', () => {
  let dir = ''
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true })
    dir = ''
  })

  it('first load: lists the scope, reads every .md of it and fills the cache', async () => {
    const cache = createMemoryFileCache()
    const { reader, reads } = spy(localVaultReader(FIXTURE))

    const result = await syncVault({ reader, cache }, LOCAL_ROOT_ID)

    expect(result).toEqual({ status: 'ok', read: 13, removed: 0, diagnostics: [], adventure: "La Crypte d'Essai", missing: null })
    expect(reads).toHaveLength(13)
    expect(reads.every((id) => id.startsWith(`${ADV}/`) || id.startsWith('Grimoire/'))).toBe(true)
    expect(reads).not.toContain('CLAUDE.md')
    const files = await cache.list()
    expect(files.every((file) => file.checksum && file.text && file.path === file.id)).toBe(true)
    expect(await cache.getRootId()).toBe(LOCAL_ROOT_ID)
    const session = proposedSession(await modelOf(cache))
    expect(session).toMatchObject({ number: 2, title: 'La crypte', hasReport: true })
  })

  it('Synchro: reports duplicate journals of a session folder, until the duplicate is removed (story 3.12)', async () => {
    dir = await mkdtemp(join(tmpdir(), 'vault-'))
    await cp(FIXTURE, dir, { recursive: true })
    const session = `${ADV}/Séances/02 - La crypte`
    await writeFile(join(dir, session, 'Notes.md'), '- note\n')
    const writer = localVaultWriter(dir)
    await writer.markJournal(`${session}/Journal.md`)
    await writer.markJournal(`${session}/Notes.md`)
    const cache = createMemoryFileCache()

    const duplicate = { path: session, message: 'Journaux en double : les notes vont dans « Journal.md »' }
    expect(await syncVault({ reader: localVaultReader(dir), cache }, LOCAL_ROOT_ID)).toMatchObject({ diagnostics: [duplicate] })
    expect(JSON.parse((await cache.getMeta(SYNC_DIAGNOSTICS_KEY))!)).toEqual([duplicate])

    await rm(join(dir, session, 'Notes.md'))
    expect(await syncVault({ reader: localVaultReader(dir), cache }, LOCAL_ROOT_ID)).toMatchObject({ diagnostics: [] })
    expect(await cache.getMeta(SYNC_DIAGNOSTICS_KEY)).toBe('[]')
  })

  it('reload online: reads again only the file changed in the vault', async () => {
    dir = await mkdtemp(join(tmpdir(), 'vault-'))
    await cp(FIXTURE, dir, { recursive: true })
    const cache = createMemoryFileCache()
    await syncVault({ reader: localVaultReader(dir), cache }, LOCAL_ROOT_ID)

    const unchanged = spy(localVaultReader(dir))
    expect(await syncVault({ reader: unchanged.reader, cache }, LOCAL_ROOT_ID)).toMatchObject({ read: 0, removed: 0 })
    expect(unchanged.reads).toEqual([])

    const prep = `${ADV}/Séances/02 - La crypte/Préparation.md`
    await writeFile(join(dir, prep), '# Nouvelle partie\n## Nouvelle scène\n')
    const changed = spy(localVaultReader(dir))
    expect(await syncVault({ reader: changed.reader, cache }, LOCAL_ROOT_ID)).toMatchObject({ read: 1 })
    expect(changed.reads).toEqual([prep])
    expect(proposedSession(await modelOf(cache))?.outline?.parts[0].scenes).toEqual(['Nouvelle scène'])
  })
})

describe('the notes of each session in the model (story 3.13)', () => {
  let dir = ''
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true })
    dir = ''
  })
  const S02 = `${ADV}/Séances/02 - La crypte`
  const ids = (lines: JournalLine[]) => lines.map((line) => (line.kind === 'note' ? line.note.id : line.text))
  const journalOf = async (cache: FileCache, number: number) =>
    (await modelOf(cache)).sessions.find((session) => session.number === number)?.journal

  /** A copy of the example vault, synced into a fresh cache. */
  async function synced() {
    dir = await mkdtemp(join(tmpdir(), 'vault-'))
    await cp(FIXTURE, dir, { recursive: true })
    const cache = createMemoryFileCache()
    const sync = () => syncVault({ reader: localVaultReader(dir), cache }, LOCAL_ROOT_ID)
    await sync()
    return { cache, sync }
  }

  it('example vault: session 02 has its three notes, the second a house rule; session 01 has none', async () => {
    const cache = createMemoryFileCache()
    await syncVault({ reader: localVaultReader(FIXTURE), cache }, LOCAL_ROOT_ID)
    const journal = (await journalOf(cache, 2))!
    expect(ids(journal)).toEqual(['nk3f9a1', 'nk3fb02', 'nk3fc77'])
    expect(journal.map((line) => line.kind === 'note' && line.note.houseRule === true)).toEqual([false, true, false])
    expect(await journalOf(cache, 1)).toEqual([])
  })

  it('keeps the creation time of each file in the cache, and the mark of a marked one', async () => {
    dir = await mkdtemp(join(tmpdir(), 'vault-'))
    await cp(FIXTURE, dir, { recursive: true })
    await localVaultWriter(dir).markJournal(`${S02}/Journal.md`)
    const cache = createMemoryFileCache()
    await syncVault({ reader: localVaultReader(dir), cache }, LOCAL_ROOT_ID)
    const files = await cache.list()
    expect(files.every((file) => typeof file.created === 'string' && !Number.isNaN(Date.parse(file.created)))).toBe(true)
    expect(files.filter((file) => file.journalMark).map((file) => file.path)).toEqual([`${S02}/Journal.md`])
  })

  it('an unreadable line and a hand-written title stay at their place', async () => {
    const { cache, sync } = await synced()
    const text = (await readFile(join(dir, S02, 'Journal.md'), 'utf8')).replace(
      '- 21:12',
      'Pause pizza\n## Fin\n- 21:12',
    )
    await writeFile(join(dir, S02, 'Journal.md'), text)
    await sync()
    expect(ids((await journalOf(cache, 2))!)).toEqual(['nk3f9a1', 'Pause pizza', '## Fin', 'nk3fb02', 'nk3fc77'])
  })

  it('renamed: reads the marked « Notes.md », never the unmarked Journal.md beside it', async () => {
    const { cache, sync } = await synced()
    await writeFile(join(dir, S02, 'Notes.md'), '- 22:00 · Ailleurs · Renommé ^nren\n')
    await localVaultWriter(dir).markJournal(`${S02}/Notes.md`)
    await sync()
    expect(ids((await journalOf(cache, 2))!)).toEqual(['nren'])
  })

  it('a note added to the journal shows at the end of the next model, after a sync', async () => {
    const { cache, sync } = await synced()
    await appendFile(join(dir, S02, 'Journal.md'), '- 22:30 · La sortie · Ils remontent. ^nk3fd10\n')
    expect(await sync()).toMatchObject({ read: 1 })
    expect(ids((await journalOf(cache, 2))!)).toEqual(['nk3f9a1', 'nk3fb02', 'nk3fc77', 'nk3fd10'])
  })

  it('a mark set alone (same text) updates the cache without reading the file again', async () => {
    const { cache } = await synced()
    expect((await cache.get(`${S02}/Journal.md`))?.journalMark).toBeUndefined()
    await localVaultWriter(dir).markJournal(`${S02}/Journal.md`)
    const { reader, reads } = spy(localVaultReader(dir))
    expect(await syncVault({ reader, cache }, LOCAL_ROOT_ID)).toMatchObject({ status: 'ok', read: 0 })
    expect(reads).toEqual([])
    expect((await cache.get(`${S02}/Journal.md`))?.journalMark).toBe(true)
  })
})

describe('syncVault', () => {
  const vaultTree = () => ({
    Aventures: {
      A: {
        'Aventure.md': f('adv', '---\ntype: aventure\n---'),
        Séances: { '01 - Un': { 'Préparation.md': f('p1', '# Partie\n## Scène') } },
        Lieux: { 'Port.md': f('port', 'port'), 'Carte.png': f('png', 'binaire') },
      },
    },
    Grimoire: { 'Règle.md': f('regle', 'règle') },
    Sources: { 'Livre.md': f('src-md', 'source'), 'Livre.pdf': f('pdf', '%PDF') },
    'CLAUDE.md': f('claude', 'consignes'),
  })

  it('never reads Sources/ nor a non-.md file', async () => {
    const { reader, reads } = spy(memoryVault(vaultTree()).reader)
    await syncVault({ reader, cache: createMemoryFileCache() }, ROOT)
    expect(reads.sort()).toEqual(['adv', 'p1', 'port', 'regle'])
  })

  it('reads a renamed file again under its new path, and removes a deleted one', async () => {
    const vault = memoryVault(vaultTree())
    const cache = createMemoryFileCache()
    await syncVault({ reader: vault.reader, cache }, ROOT)

    const lieux = folderAt(vault.tree, 'Aventures', 'A', 'Lieux')
    lieux['Port Ulysse.md'] = lieux['Port.md']
    delete lieux['Port.md']
    delete folderAt(vault.tree, 'Grimoire')['Règle.md']
    const { reader, reads } = spy(vault.reader)

    expect(await syncVault({ reader, cache }, ROOT)).toMatchObject({ status: 'ok', read: 1, removed: 1 })
    expect(reads).toEqual(['port'])
    expect(await cache.get('port')).toMatchObject({ path: 'Aventures/A/Lieux/Port Ulysse.md', text: 'port' })
    expect(await cache.get('regle')).toBeUndefined()
  })

  it('keeps the last valid version of a file that became empty, with a diagnostic', async () => {
    const vault = memoryVault(vaultTree())
    const cache = createMemoryFileCache()
    await syncVault({ reader: vault.reader, cache }, ROOT)
    findFile(vault.tree, 'p1')!.text = '  \n'

    const result = await syncVault({ reader: vault.reader, cache }, ROOT)

    expect(result).toMatchObject({
      status: 'ok',
      diagnostics: [{ message: expect.stringContaining('vide'), path: 'Aventures/A/Séances/01 - Un/Préparation.md' }],
    })
    expect((await cache.get('p1'))?.text).toBe('# Partie\n## Scène')
    expect(proposedSession(await modelOf(cache))?.outline?.parts[0].scenes).toEqual(['Scène'])
  })

  it('stores an empty file seen for the first time, with a diagnostic', async () => {
    const tree = vaultTree()
    folderAt(tree, 'Grimoire')['Vide.md'] = f('vide', '')
    const cache = createMemoryFileCache()
    const result = await syncVault({ reader: memoryVault(tree).reader, cache }, ROOT)
    expect(result).toMatchObject({ diagnostics: [{ message: 'Fichier vide dans Drive', path: 'Grimoire/Vide.md' }] })
    expect(await cache.get('vide')).toMatchObject({ text: '' })
  })

  it('keeps the diagnostics of the last successful sync in the cache, replaced at each sync', async () => {
    const vault = memoryVault(vaultTree())
    const cache = createMemoryFileCache()
    await syncVault({ reader: vault.reader, cache }, ROOT)
    findFile(vault.tree, 'p1')!.text = ''
    await syncVault({ reader: vault.reader, cache }, ROOT)
    expect(JSON.parse((await cache.getMeta(SYNC_DIAGNOSTICS_KEY))!)).toMatchObject([{ message: expect.stringContaining('vide') }])
    findFile(vault.tree, 'p1')!.text = '# Retour'
    await syncVault({ reader: vault.reader, cache }, ROOT)
    expect(await cache.getMeta(SYNC_DIAGNOSTICS_KEY)).toBe('[]')
  })

  it('writes nothing when a read of a later batch fails, even for another root', async () => {
    const before = [{ id: 'old', path: 'Grimoire/Ancienne.md', checksum: 'x', text: 'ancienne' }]
    for (const root of ['other-root', ROOT]) {
      const cache = createMemoryFileCache(before, root)
      const vault = memoryVault(vaultTree())
      let calls = 0
      const reader: VaultReader = {
        listChildren: vault.reader.listChildren,
        readText: async (id) => {
          calls += 1
          if (calls === 4) throw new VaultError('rate-limited')
          return vault.reader.readText(id)
        },
      }
      expect(await syncVault({ reader, cache }, ROOT)).toMatchObject({ status: 'error', kind: 'rate-limited' })
      expect(await cache.list()).toEqual(before)
      expect(await cache.getRootId()).toBe(root)
      expect(await cache.getMeta(SYNC_DIAGNOSTICS_KEY)).toBeNull()
    }
  })

  it('never has more Drive calls in flight than the limit', async () => {
    const vault = memoryVault(vaultTree())
    let active = 0
    let peak = 0
    const slow = <T>(call: () => Promise<T>) => async () => {
      active += 1
      peak = Math.max(peak, active)
      await new Promise((resolve) => setTimeout(resolve, 1))
      try {
        return await call()
      } finally {
        active -= 1
      }
    }
    const reader: VaultReader = {
      listChildren: (id) => slow(() => vault.reader.listChildren(id))(),
      readText: (id) => slow(() => vault.reader.readText(id))(),
    }
    expect(await syncVault({ reader, cache: createMemoryFileCache() }, ROOT)).toMatchObject({ status: 'ok' })
    expect(peak).toBeLessThanOrEqual(4)
    expect(peak).toBeGreaterThan(1)
  })

  it('keeps the last valid version of a file that cannot be read, with a diagnostic', async () => {
    const vault = memoryVault(vaultTree())
    const cache = createMemoryFileCache()
    await syncVault({ reader: vault.reader, cache }, ROOT)
    findFile(vault.tree, 'port')!.text = 'changé'
    const reader: VaultReader = {
      listChildren: vault.reader.listChildren,
      readText: async () => {
        throw new VaultError('forbidden')
      },
    }

    const result = await syncVault({ reader, cache }, ROOT)

    expect(result).toMatchObject({ status: 'ok', diagnostics: [{ message: expect.stringContaining('illisible') }] })
    expect((await cache.get('port'))?.text).toBe('port')
  })

  /** The vault with a second adventure, « Zénith », after « A ». */
  const twoAdventures = () => {
    const tree = vaultTree()
    return memoryVault({
      ...tree,
      Aventures: { Zénith: { 'Aventure.md': f('z', 'z'), Séances: { '09 - z': { 'Préparation.md': f('pz', '# Z') } } }, ...tree.Aventures },
    })
  }
  const adventuresMeta = async (cache: FileCache) => JSON.parse((await cache.getMeta(ADVENTURES_KEY))!)

  it('opens the first adventure by alphabetical order when there are several, without diagnostic, and keeps the list', async () => {
    const cache = createMemoryFileCache()
    const result = await syncVault({ reader: twoAdventures().reader, cache }, ROOT)

    expect(result).toMatchObject({ status: 'ok', diagnostics: [] })
    expect((await cache.list()).map((file) => file.id).sort()).toEqual(['adv', 'p1', 'port', 'regle'])
    expect((await modelOf(cache)).adventure).toBe('A')
    expect(await adventuresMeta(cache)).toEqual({ names: ['A', 'Zénith'], missing: null })
  })

  it('opens the adventure wanted, and only it: the files of the other one leave the cache', async () => {
    const vault = twoAdventures()
    const cache = createMemoryFileCache()
    await syncVault({ reader: vault.reader, cache }, ROOT)
    expect(await syncVault({ reader: vault.reader, cache }, ROOT, 'Zénith')).toMatchObject({ status: 'ok', diagnostics: [] })

    expect((await cache.list()).map((file) => file.id).sort()).toEqual(['pz', 'regle', 'z'])
    expect((await modelOf(cache)).adventure).toBe('Zénith')
    expect(await adventuresMeta(cache)).toEqual({ names: ['A', 'Zénith'], missing: null })
  })

  it('a wanted adventure gone from the vault: the first opens, and the meta says which one is missing', async () => {
    const cache = createMemoryFileCache()
    expect(await syncVault({ reader: twoAdventures().reader, cache }, ROOT, 'Disparue')).toMatchObject({ status: 'ok', adventure: 'A', missing: 'Disparue' })

    expect((await modelOf(cache)).adventure).toBe('A')
    expect(await adventuresMeta(cache)).toEqual({ names: ['A', 'Zénith'], missing: 'Disparue' })
  })

  it('a failed sync towards another adventure leaves the cache and its list as they were', async () => {
    const vault = twoAdventures()
    const cache = createMemoryFileCache()
    await syncVault({ reader: vault.reader, cache }, ROOT)
    const before = await cache.list()
    const meta = await cache.getMeta(ADVENTURES_KEY)
    const failing: VaultReader = {
      listChildren: vault.reader.listChildren,
      readText: async () => {
        throw new VaultError('rate-limited')
      },
    }

    expect(await syncVault({ reader: failing, cache }, ROOT, 'Zénith')).toMatchObject({ status: 'error', kind: 'rate-limited' })
    expect(await cache.list()).toEqual(before)
    expect(await cache.getMeta(ADVENTURES_KEY)).toBe(meta)
  })

  it('keeps the cache untouched when Drive fails during the sync', async () => {
    const vault = memoryVault(vaultTree())
    const cache = createMemoryFileCache()
    await syncVault({ reader: vault.reader, cache }, ROOT)
    const before = await cache.list()
    delete folderAt(vault.tree, 'Grimoire')['Règle.md']
    findFile(vault.tree, 'p1')!.text = '# Autre'

    const rateLimited: VaultReader = {
      listChildren: vault.reader.listChildren,
      readText: async () => {
        throw new VaultError('rate-limited', 'User rate limit exceeded')
      },
    }
    expect(await syncVault({ reader: rateLimited, cache }, ROOT)).toEqual({
      status: 'error',
      kind: 'rate-limited',
      detail: 'User rate limit exceeded',
    })
    const expired: VaultReader = {
      listChildren: async () => {
        throw new VaultError('auth-expired')
      },
      readText: vault.reader.readText,
    }
    expect(await syncVault({ reader: expired, cache }, ROOT)).toMatchObject({ status: 'error', kind: 'auth-expired' })
    expect(await cache.list()).toEqual(before)
  })

  it('empties the cache when another vault root is synced', async () => {
    const cache = createMemoryFileCache([{ id: 'other', path: 'Grimoire/X.md', text: 'x' }], 'other-root')
    await syncVault({ reader: memoryVault(vaultTree()).reader, cache }, ROOT)
    expect(await cache.get('other')).toBeUndefined()
    expect(await cache.getRootId()).toBe(ROOT)
  })

  it('keeps the IDs of the folders of the scope in the cache, never those outside it', async () => {
    const cache = createMemoryFileCache()
    await syncVault({ reader: memoryVault(vaultTree()).reader, cache }, ROOT)
    const folders: string[] = JSON.parse((await cache.getMeta(SCOPE_FOLDERS_KEY))!)
    expect(folders.sort()).toEqual(
      [
        ROOT,
        'root/Aventures',
        'root/Aventures/A',
        'root/Aventures/A/Lieux',
        'root/Aventures/A/Séances',
        'root/Aventures/A/Séances/01 - Un',
        'root/Grimoire',
      ].sort(),
    )
  })

  it('keeps the ID of each session folder by its path, rewritten at each sync (AD-9)', async () => {
    const cache = createMemoryFileCache()
    const vault = memoryVault(vaultTree())
    await syncVault({ reader: vault.reader, cache }, ROOT)
    const folders = async () => JSON.parse((await cache.getMeta(SESSION_FOLDERS_KEY))!) as Record<string, string>
    expect(await folders()).toEqual({ 'Aventures/A/Séances/01 - Un': 'root/Aventures/A/Séances/01 - Un' })
    await cache.setMeta(SESSION_FOLDERS_KEY, '{}')
    await syncVault({ reader: vault.reader, cache }, ROOT)
    expect(await folders()).toEqual({ 'Aventures/A/Séances/01 - Un': 'root/Aventures/A/Séances/01 - Un' })
  })
})
