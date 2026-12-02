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
})
