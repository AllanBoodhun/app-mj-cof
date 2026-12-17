import { cp, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { act, StrictMode, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, vi } from 'vitest'
import { LOCAL_ROOT_ID, localVaultReader } from '../../../adapters/local/localVaultReader'
import { createMemoryFileCache } from '../../../adapters/memory/memoryFileCache'
import { createMemoryLocalState } from '../../../adapters/memory/memoryLocalState'
import { createMemoryNoteOutbox } from '../../../adapters/memory/memoryNoteOutbox'
import { createMemoryTabLock } from '../../../adapters/memory/memoryTabLock'
import { createMemoryVaultChanges } from '../../../adapters/memory/memoryVaultChanges'
import { createSessionApp, type PollState, type SessionApp, type SessionAppDeps } from '../../../app/session'
import { SessionPage } from './SessionPage'

// The base of the page tests: one wait, one mount, one cleanup, two refresh gestures; each file builds on it.
// `import.meta.dirname`: the global `URL` is happy-dom's here, which `fileURLToPath` refuses.
const FIXTURE = join(import.meta.dirname, '../../../../fixtures/vault-exemple')
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** The copy of the example vault of the running test, removed after it. */
export let dir = ''
const roots: Root[] = []
afterEach(async () => {
  vi.useRealTimers()
  for (const root of roots.splice(0)) act(() => root.unmount())
  document.body.innerHTML = ''
  if (dir) await rm(dir, { recursive: true, force: true })
  dir = ''
})

/** Lets `task`, then the pending promises, I/O and React updates run; `setImmediate` is never faked here. */
export async function settle(task?: Promise<unknown>) {
  await act(async () => {
    await task
    for (let round = 0; round < 20; round += 1) await new Promise((resolve) => setImmediate(resolve))
  })
}

/** Copies the example vault for this test; `prepare` edits the copy. */
export async function copyVault(prepare?: (dir: string) => Promise<unknown>, prefix = 'vault-') {
  dir = await mkdtemp(join(tmpdir(), prefix))
  await cp(FIXTURE, dir, { recursive: true })
  await prepare?.(dir)
  return dir
}

/** The vault on the copy, its changes reported by `changes` as Drive would. */
export function vaultOf(changes: ReturnType<typeof createMemoryVaultChanges>, reader = localVaultReader(dir)): SessionAppDeps['vault'] {
  return { ...reader, startPageToken: changes.startPageToken, listChanges: changes.listChanges }
}

/** The application on the copy and on in-memory adapters (signed in, online), each overridable by `deps`; already synced on this device. */
export async function syncedApp(deps: Partial<SessionAppDeps> = {}, changes = createMemoryVaultChanges()) {
  const app = createSessionApp({
    auth: { getToken: async () => 'token', signIn: async () => {}, isSignedIn: () => true, invalidate: () => {} },
    vault: vaultOf(changes),
    outbox: createMemoryNoteOutbox(),
    cache: createMemoryFileCache(),
    state: createMemoryLocalState(),
    lock: createMemoryTabLock(),
    ...deps,
  })
  // The device already holds the vault and its root folder: the page shows the cache, then syncs.
  await app.sync(LOCAL_ROOT_ID)
  return { app, changes }
}

/** Every sync and every background refresh `app` runs from now on. */
export type Watched = { syncs: Promise<unknown>[]; polls: Promise<PollState>[] }
/** Renders `node` in a new container of the body; unmounted after the test. */
export function render(node: ReactNode) {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  roots.push(root)
  act(() => root.render(node))
  return {
    container,
    root,
    unmount() {
      act(() => root.unmount())
      if (roots.includes(root)) roots.splice(roots.indexOf(root), 1)
      container.remove()
    },
  }
}

/** Renders `SessionPage` on `app` in `StrictMode`, then waits for the sync it runs when it mounts. */
export async function mountPage(app: SessionApp) {
  const watched: Watched = { syncs: [], polls: [] }
  const { sync, poll } = app
  app.sync = (ref) => {
    const running = sync(ref)
    watched.syncs.push(running)
    return running
  }
  app.poll = (ref) => {
    const running = poll(ref)
    watched.polls.push(running)
    return running
  }
  const page = render(
    <StrictMode>
      <SessionPage app={app} />
    </StrictMode>,
  )
  await settle()
  // A slow machine may still be in the mount sync: wait for it, so that refreshes run.
  await settle(Promise.all(watched.syncs))
  return { ...page, ...watched }
}

/** Waits for the end of any sync or refresh still running: a refresh started during one only answers `busy`. */
const idle = ({ syncs, polls }: Watched) => settle(Promise.all([...syncs, ...polls]))

/** Runs one background refresh, as when the network comes back, and gives the answer of its only poll. */
export async function refreshOnce(watched: Watched): Promise<PollState> {
  const { polls } = watched
  await idle(watched)
  const before = polls.length
  act(() => void window.dispatchEvent(new Event('online')))
  expect(polls.length).toBe(before + 1)
  const result = await polls[before]
  await settle()
  return result
}

/**
 * Runs background refreshes until one sees the vault, up to 5: a refresh started while another task
 * runs answers `busy`, one started just after the refresh that saw the change answers `unchanged`.
 */
export async function refreshUntilSeen(watched: Watched) {
  const { polls } = watched
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await idle(watched)
    const before = polls.length
    act(() => void window.dispatchEvent(new Event('online')))
    await settle(Promise.all(polls.slice(before)))
    expect(polls.length).toBeGreaterThan(before)
    const states = (await Promise.all(polls.slice(before))).map((state) => state.status)
    expect(states.filter((status) => status !== 'ok' && status !== 'busy' && status !== 'unchanged')).toEqual([])
    const done = states.filter((status) => status === 'ok').length
    expect(done).toBeLessThanOrEqual(1)
    if (done === 1) return
  }
  throw new Error('no background refresh ran after 5 attempts')
}
