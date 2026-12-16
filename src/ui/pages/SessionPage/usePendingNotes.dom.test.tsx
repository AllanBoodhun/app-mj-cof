// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { PendingNotes, SessionApp, TabRole } from '../../../app/session'
import { usePendingNotes, type PendingNotesState } from './usePendingNotes'

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

let root: Root | null = null
afterEach(() => {
  if (root) act(() => root?.unmount())
  root = null
})

describe('usePendingNotes (story 3.15)', () => {
  it('leader → follower → leader: no stale count, overdue nor refusal while the outbox is read again', async () => {
    let pending: () => Promise<PendingNotes> = async () => ({ count: 2, oldestQueuedAt: Date.now() - 10 * 60_000 })
    const app = { notes: { pending: () => pending(), storage: () => 'refused', subscribe: () => () => {} } } as unknown as SessionApp
    const seen: PendingNotesState[] = []
    function Probe({ role }: { role: TabRole }) {
      seen.push(usePendingNotes(app, role))
      return null
    }
    root = createRoot(document.createElement('div'))
    await act(async () => root?.render(<Probe role="leader" />))
    expect(seen.at(-1)).toEqual({ count: 2, overdue: true, storageRefused: true })

    await act(async () => root?.render(<Probe role="follower" />))
    expect(seen.at(-1)).toEqual({ count: 0, overdue: false, storageRefused: false })

    // The next read never ends: only what the tab showed before could appear.
    pending = () => new Promise(() => {})
    const from = seen.length
    await act(async () => root?.render(<Probe role="leader" />))
    expect(seen.slice(from)).not.toHaveLength(0)
    for (const state of seen.slice(from)) expect(state).toEqual({ count: 0, overdue: false, storageRefused: false })
  })

  /** The state the hook shows for the leading tab of an app whose outbox answers `pending`. */
  async function shown(pending: PendingNotes, storage: string | null, answeredHere: boolean) {
    const app = { notes: { pending: async () => pending, storage: () => storage, answeredHere: () => answeredHere, subscribe: () => () => {} } } as unknown as SessionApp
    const seen: PendingNotesState[] = []
    function Probe() {
      seen.push(usePendingNotes(app, 'leader'))
      return null
    }
    root = createRoot(document.createElement('div'))
    await act(async () => root?.render(<Probe />))
    act(() => root?.unmount())
    root = null
    return seen.at(-1)
  }

  it('File illisible: unreadable, no count', async () => {
    expect(await shown({ count: 0, oldestQueuedAt: null, unreadable: true }, null, false)).toEqual({
      count: 0,
      overdue: false,
      storageRefused: false,
      unreadable: true,
    })
  })

  it('Refus puis rechargement: a refusal kept by an earlier page shows only while notes wait; one of this tab always', async () => {
    const one = { count: 1, oldestQueuedAt: Date.now() }
    const none = { count: 0, oldestQueuedAt: null }
    expect((await shown(one, 'refused', false))?.storageRefused).toBe(true)
    expect((await shown(none, 'refused', false))?.storageRefused).toBe(false)
    expect((await shown(none, 'refused', true))?.storageRefused).toBe(true)
    expect((await shown(one, 'granted', false))?.storageRefused).toBe(false)
  })
})
