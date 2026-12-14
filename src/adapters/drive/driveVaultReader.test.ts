import { describe, expect, it } from 'vitest'
import { VaultError, type AuthSession } from '../../ports'
import { createDriveVaultReader } from './driveVaultReader'

// No network: fetch is replaced by a stub (no automated test calls Drive).
const auth = (): AuthSession & { invalidated: boolean } => {
  const session = {
    invalidated: false,
    getToken: async () => 'token',
    signIn: async () => undefined,
    isSignedIn: () => true,
    invalidate: () => {
      session.invalidated = true
    },
  }
  return session
}

const reply = (status: number, body: unknown) => async () =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** A Drive that never answers, as `fetch` does: only an abort of the request's signal ends it. */
const silentFetch = (seen: Array<AbortSignal | undefined>) =>
  ((_url: string, init?: RequestInit) => {
    seen.push(init?.signal ?? undefined)
    return new Promise<Response>((_resolve, reject) => {
      if (init?.signal?.aborted) reject(new DOMException('The operation was aborted.', 'AbortError'))
      init?.signal?.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError')))
    })
  }) as typeof fetch

async function kindOf(status: number, body: unknown) {
  const reader = createDriveVaultReader(auth(), reply(status, body) as typeof fetch)
  try {
    await reader.listChildren('folder')
  } catch (error) {
    return (error as VaultError).kind
  }
  return 'no error'
}

describe('driveVaultReader', () => {
  it('maps Drive errors to typed errors', async () => {
    expect(await kindOf(401, {})).toBe('auth-expired')
    expect(await kindOf(403, { error: { errors: [{ reason: 'userRateLimitExceeded' }] } })).toBe('rate-limited')
    expect(await kindOf(403, { error: { errors: [{ reason: 'insufficientPermissions' }] } })).toBe('forbidden')
    expect(await kindOf(404, {})).toBe('not-found')
    expect(await kindOf(429, {})).toBe('rate-limited')
    expect(await kindOf(500, {})).toBe('rate-limited')
    expect(await kindOf(503, {})).toBe('rate-limited')
    expect(await kindOf(400, { error: { message: 'Invalid query' } })).toBe('forbidden')
  })

  it('maps a network failure to offline', async () => {
    const failing = (async () => {
      throw new TypeError('Failed to fetch')
    }) as typeof fetch
    await expect(createDriveVaultReader(auth(), failing).readText('x')).rejects.toMatchObject({ kind: 'offline' })
  })

  it('lists children across pages and flags folders', async () => {
    const urls: string[] = []
    const pages = [
      { nextPageToken: 'p2', files: [{ id: 'a', name: 'Aventures', mimeType: 'application/vnd.google-apps.folder' }] },
      { files: [{ id: 'b', name: 'CLAUDE.md', mimeType: 'text/markdown', md5Checksum: 'd41d8c' }] },
    ]
    const fetchFn = (async (url: string) => {
      urls.push(url)
      return new Response(JSON.stringify(pages[urls.length - 1]))
    }) as typeof fetch
    const entries = await createDriveVaultReader(auth(), fetchFn).listChildren('root')
    expect(entries).toEqual([
      { id: 'a', name: 'Aventures', isFolder: true },
      { id: 'b', name: 'CLAUDE.md', isFolder: false, checksum: 'd41d8c' },
    ])
    expect(urls[1]).toContain('pageToken=p2')
    expect(new URL(urls[0]).searchParams.get('fields')).toContain('md5Checksum')
  })

  it('lists the creation time and the journal mark (story 3.12)', async () => {
    const urls: string[] = []
    const files = [
      { id: 'j', name: 'Notes.md', mimeType: 'text/markdown', createdTime: '2026-12-01T10:00:00.000Z', appProperties: { cofMj: 'journal' } },
      { id: 'k', name: 'Journal.md', mimeType: 'text/markdown', createdTime: '2026-12-02T10:00:00.000Z', appProperties: { other: 'x' } },
    ]
    const fetchFn = (async (url: string) => {
      urls.push(url)
      return new Response(JSON.stringify({ files }))
    }) as typeof fetch
    expect(await createDriveVaultReader(auth(), fetchFn).listChildren('session')).toEqual([
      { id: 'j', name: 'Notes.md', isFolder: false, created: '2026-12-01T10:00:00.000Z', journalMark: true },
      { id: 'k', name: 'Journal.md', isFolder: false, created: '2026-12-02T10:00:00.000Z' },
    ])
    const fields = new URL(urls[0]).searchParams.get('fields')
    expect(fields).toContain('createdTime')
    expect(fields).toContain('appProperties')
  })

  it('only sends GET requests', async () => {
    const methods: string[] = []
    const fetchFn = (async (_url: string, init?: RequestInit) => {
      methods.push(init?.method ?? 'GET')
      return new Response(JSON.stringify({ files: [] }))
    }) as typeof fetch
    const reader = createDriveVaultReader(auth(), fetchFn)
    await reader.listChildren('root')
    await reader.readText('file')
    expect(methods).toEqual(['GET', 'GET'])
  })

  it('forgets the token after a 401', async () => {
    const session = auth()
    await createDriveVaultReader(session, reply(401, {}) as typeof fetch).readText('x').catch(() => undefined)
    expect(session.invalidated).toBe(true)
  })

  it('takes a start page token', async () => {
    const urls: string[] = []
    const fetchFn = (async (url: string) => {
      urls.push(url)
      return new Response(JSON.stringify({ startPageToken: '42' }))
    }) as typeof fetch
    expect(await createDriveVaultReader(auth(), fetchFn).startPageToken()).toBe('42')
    expect(new URL(urls[0]).pathname).toBe('/drive/v3/changes/startPageToken')
  })

  it('lists changes across pages, removed and trashed files included, with reduced fields', async () => {
    const urls: string[] = []
    const pages = [
      {
        nextPageToken: 'p2',
        changes: [
          { fileId: 'a', removed: false, file: { parents: ['folder'], trashed: false } },
          { fileId: 'b', removed: true },
        ],
      },
      { newStartPageToken: 'next', changes: [{ fileId: 'c', removed: false, file: { parents: ['x'], trashed: true } }, { removed: false }] },
    ]
    const fetchFn = (async (url: string) => {
      urls.push(url)
      return new Response(JSON.stringify(pages[urls.length - 1]))
    }) as typeof fetch
    const page = await createDriveVaultReader(auth(), fetchFn).listChanges('start')
    expect(page).toEqual({
      changes: [
        { fileId: 'a', removed: false, parents: ['folder'] },
        { fileId: 'b', removed: true },
        { fileId: 'c', removed: true, parents: ['x'] },
      ],
      newToken: 'next',
    })
    const first = new URL(urls[0]).searchParams
    expect(first.get('pageToken')).toBe('start')
    expect(first.get('includeRemoved')).toBe('true')
    expect(first.get('fields')).toBe('nextPageToken,newStartPageToken,changes(fileId,removed,file(parents,trashed))')
    expect(new URL(urls[1]).searchParams.get('pageToken')).toBe('p2')
  })

  it('reports a page token Drive refuses (404, 410, or 400 on pageToken) as not-found', async () => {
    const onToken = { error: { message: 'Invalid Value', errors: [{ reason: 'invalid', location: 'pageToken' }] } }
    for (const [status, body] of [[404, onToken], [410, onToken], [400, onToken]] as const) {
      const reader = createDriveVaultReader(auth(), reply(status, body) as typeof fetch)
      await expect(reader.listChanges('old')).rejects.toMatchObject({ kind: 'not-found', detail: 'Invalid Value' })
    }
    const badFields = { error: { message: 'Invalid field selection', errors: [{ reason: 'invalidParameter', location: 'fields' }] } }
    const other = createDriveVaultReader(auth(), reply(400, badFields) as typeof fetch)
    await expect(other.listChanges('old')).rejects.toMatchObject({ kind: 'forbidden', detail: 'Invalid field selection' })
    const bare = createDriveVaultReader(auth(), reply(400, { error: { message: 'Bad Request' } }) as typeof fetch)
    await expect(bare.listChanges('old')).rejects.toMatchObject({ kind: 'forbidden' })
    const expired = createDriveVaultReader(auth(), reply(401, {}) as typeof fetch)
    await expect(expired.listChanges('old')).rejects.toMatchObject({ kind: 'auth-expired' })
  })

  it('passes the signal to fetch: an aborted read or listing fails as offline', async () => {
    const seen: Array<AbortSignal | undefined> = []
    const reader = createDriveVaultReader(auth(), silentFetch(seen))
    const controller = new AbortController()
    const reading = reader.readText('j', { signal: controller.signal })
    const listing = reader.listChildren('f', { signal: controller.signal })
    await Promise.resolve()
    await Promise.resolve()
    controller.abort()
    await expect(reading).rejects.toMatchObject({ kind: 'offline' })
    await expect(listing).rejects.toMatchObject({ kind: 'offline' })
    expect(seen).toEqual([controller.signal, controller.signal])
  })
})
