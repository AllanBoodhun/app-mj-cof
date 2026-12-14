import { describe, expect, it } from 'vitest'
import type { AuthSession, VaultError } from '../../ports'
import { createDriveVaultWriter } from './driveVaultWriter'

// No network: fetch is replaced by a stub that records each request.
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

function fakeFetch(status: number, body: unknown) {
  const calls: Array<{ url: string; init: RequestInit }> = []
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  }) as unknown as typeof fetch
  return { fn, calls }
}

/** A Drive that never answers, as `fetch` does: only an abort of the request's signal ends it. */
const silentFetch = (seen: Array<AbortSignal | undefined>) =>
  ((_url: string, init?: RequestInit) => {
    seen.push(init?.signal ?? undefined)
    return new Promise<Response>((_resolve, reject) => {
      if (init?.signal?.aborted) reject(new DOMException('The operation was aborted.', 'AbortError'))
      init?.signal?.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError')))
    })
  }) as typeof fetch

describe('driveVaultWriter', () => {
  it('creates a text file by a multipart upload in the given folder', async () => {
    const fetch = fakeFetch(200, { id: 'f1', name: 'Journal.md', mimeType: 'text/markdown', md5Checksum: 'abc' })
    const entry = await createDriveVaultWriter(auth(), fetch.fn).createText('folder-1', 'Journal.md', 'Texte é\n')
    expect(entry).toEqual({ id: 'f1', name: 'Journal.md', isFolder: false, checksum: 'abc' })
    const [{ url, init }] = fetch.calls
    expect(url.startsWith('https://www.googleapis.com/upload/drive/v3/files?')).toBe(true)
    const params = new URL(url).searchParams
    expect(params.get('uploadType')).toBe('multipart')
    expect(params.get('supportsAllDrives')).toBe('true')
    expect(init.method).toBe('POST')
    const headers = init.headers as Record<string, string>
    expect(headers.Authorization).toBe('Bearer token')
    const boundary = /boundary=(.+)$/.exec(headers['Content-Type'])?.[1]
    expect(headers['Content-Type']).toMatch(/^multipart\/related; boundary=/)
    const body = String(init.body)
    expect(body).toContain(JSON.stringify({ name: 'Journal.md', parents: ['folder-1'], mimeType: 'text/markdown' }))
    expect(body).toContain('\r\n\r\nTexte é\n\r\n')
    expect(body.endsWith(`--${boundary}--\r\n`)).toBe(true)
  })

  it('creates a journal with its mark in the metadata, and reads it back from the answer', async () => {
    const answer = { id: 'f1', name: 'Journal.md', mimeType: 'text/markdown', createdTime: '2026-12-13T20:00:00.000Z', appProperties: { cofMj: 'journal' } }
    const fetch = fakeFetch(200, answer)
    const entry = await createDriveVaultWriter(auth(), fetch.fn).createText('folder-1', 'Journal.md', 'x', { journalMark: true })
    expect(entry).toEqual({ id: 'f1', name: 'Journal.md', isFolder: false, created: '2026-12-13T20:00:00.000Z', journalMark: true })
    const [{ url, init }] = fetch.calls
    expect(String(init.body)).toContain(
      JSON.stringify({ name: 'Journal.md', parents: ['folder-1'], mimeType: 'text/markdown', appProperties: { cofMj: 'journal' } }),
    )
    expect(new URL(url).searchParams.get('fields')).toContain('appProperties')
  })

  it('puts the journal mark by a JSON PATCH of the metadata only', async () => {
    const fetch = fakeFetch(200, { id: 'f/1' })
    await createDriveVaultWriter(auth(), fetch.fn).markJournal('f/1')
    const [{ url, init }] = fetch.calls
    const parsed = new URL(url)
    expect(`${parsed.origin}${parsed.pathname}`).toBe('https://www.googleapis.com/drive/v3/files/f%2F1')
    expect(parsed.searchParams.get('supportsAllDrives')).toBe('true')
    expect(parsed.searchParams.has('uploadType')).toBe(false)
    expect(init.method).toBe('PATCH')
    const headers = init.headers as Record<string, string>
    expect(headers['Content-Type']).toMatch(/^application\/json/)
    expect(headers.Authorization).toBe('Bearer token')
    expect(JSON.parse(String(init.body))).toEqual({ appProperties: { cofMj: 'journal' } })
  })

  it('replaces the whole text of a file by a media upload', async () => {
    const fetch = fakeFetch(200, { id: 'f/1' })
    await createDriveVaultWriter(auth(), fetch.fn).writeText('f/1', 'Tout le texte\n')
    const [{ url, init }] = fetch.calls
    const parsed = new URL(url)
    expect(`${parsed.origin}${parsed.pathname}`).toBe('https://www.googleapis.com/upload/drive/v3/files/f%2F1')
    expect(parsed.searchParams.get('uploadType')).toBe('media')
    expect(parsed.searchParams.get('supportsAllDrives')).toBe('true')
    expect(init.method).toBe('PATCH')
    expect(init.body).toBe('Tout le texte\n')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer token')
  })

  it('maps Drive errors as the reader does, and forgets an expired token', async () => {
    const kindOf = async (status: number, body: unknown, session = auth()) => {
      try {
        await createDriveVaultWriter(session, fakeFetch(status, body).fn).writeText('f', 'x')
      } catch (error) {
        return (error as VaultError).kind
      }
      return 'no error'
    }
    const session = auth()
    expect(await kindOf(401, {}, session)).toBe('auth-expired')
    expect(session.invalidated).toBe(true)
    expect(await kindOf(403, { error: { errors: [{ reason: 'userRateLimitExceeded' }] } })).toBe('rate-limited')
    expect(await kindOf(403, { error: { errors: [{ reason: 'insufficientPermissions' }] } })).toBe('forbidden')
    expect(await kindOf(404, {})).toBe('not-found')
    expect(await kindOf(500, {})).toBe('rate-limited')
  })

  it('maps a network failure to offline', async () => {
    const failing = (async () => {
      throw new TypeError('Failed to fetch')
    }) as typeof fetch
    await expect(createDriveVaultWriter(auth(), failing).createText('d', 'Journal.md', 'x')).rejects.toMatchObject({
      kind: 'offline',
    })
  })

  it('passes the signal to fetch: an aborted write or creation fails as offline', async () => {
    const seen: Array<AbortSignal | undefined> = []
    const writer = createDriveVaultWriter(auth(), silentFetch(seen))
    const controller = new AbortController()
    const writing = writer.writeText('j', 'x', { signal: controller.signal })
    const creating = writer.createText('d', 'Journal.md', 'x', { journalMark: true, signal: controller.signal })
    await Promise.resolve()
    await Promise.resolve()
    controller.abort()
    await expect(writing).rejects.toMatchObject({ kind: 'offline' })
    await expect(creating).rejects.toMatchObject({ kind: 'offline' })
    expect(seen).toEqual([controller.signal, controller.signal])
  })
})
