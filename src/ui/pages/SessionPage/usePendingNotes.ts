import { useEffect, useState } from 'react'
import { leadsTab, type SessionApp, type TabRole, type VaultSnapshot } from '../../../app/session'
import { STORAGE_NOT_KEPT } from '../../labels'

/** A note waiting longer than this is counted in the status line (C5). */
export const NOTE_OVERDUE_MS = 5 * 60_000
/** The outbox is read again this often, so that the count shows within a minute of the 5 min. */
export const PENDING_NOTES_REFRESH_MS = 30_000

export interface PendingNotesState {
  count: number
  /** The oldest note has waited more than `NOTE_OVERDUE_MS`. */
  overdue: boolean
  /**
   * The browser said no to keeping the outbox (AD-9): to this tab, or to an earlier page
   * while notes still wait.
   */
  storageRefused: boolean
  /** The outbox could not be read: the count says nothing (C5). Set only when true. */
  unreadable?: boolean
}

const NONE: PendingNotesState = { count: 0, overdue: false, storageRefused: false }

const same = (a: PendingNotesState, b: PendingNotesState) =>
  a.count === b.count && a.overdue === b.overdue && a.storageRefused === b.storageRefused && a.unreadable === b.unreadable

/**
 * The outbox as the status line shows it (AD-9, C5): the waiting notes, whether one
 * waits for too long, and a refusal to keep them. Read again at each change the
 * app tells, and every `PENDING_NOTES_REFRESH_MS`. Only the leading tab shows them
 * (AD-10): any other role sees none.
 */
export function usePendingNotes(app: SessionApp, role: TabRole): PendingNotesState {
  const [state, setState] = useState<PendingNotesState>(NONE)
  const leads = leadsTab(role)

  useEffect(() => {
    if (!leads) return
    let alive = true
    let reading = 0
    async function refresh() {
      const turn = ++reading
      const { count, oldestQueuedAt, unreadable } = await app.notes.pending()
      // Only the last read counts: an older one may end after it.
      if (!alive || turn !== reading) return
      const next: PendingNotesState = {
        count,
        overdue: oldestQueuedAt !== null && Date.now() - oldestQueuedAt > NOTE_OVERDUE_MS,
        // An answer kept by an earlier page shows only while notes wait (2026-12-17).
        storageRefused: app.notes.storage() === 'refused' && (count > 0 || app.notes.answeredHere()),
        ...(unreadable && { unreadable: true }),
      }
      setState((previous) => (same(previous, next) ? previous : next))
    }
    void refresh()
    const unsubscribe = app.notes.subscribe(() => void refresh())
    const timer = setInterval(() => void refresh(), PENDING_NOTES_REFRESH_MS)
    return () => {
      alive = false
      unsubscribe()
      clearInterval(timer)
      // A tab that leads again starts from nothing, never from what it showed before.
      setState(NONE)
    }
  }, [app, leads])

  return leads ? state : NONE
}

/** `snapshot` with the point to check of a refused storage among its diagnostics, without path. */
export function withStorageDiagnostic(snapshot: VaultSnapshot, storageRefused: boolean): VaultSnapshot {
  if (!storageRefused) return snapshot
  return { ...snapshot, diagnostics: [...snapshot.diagnostics, { message: STORAGE_NOT_KEPT }] }
}
