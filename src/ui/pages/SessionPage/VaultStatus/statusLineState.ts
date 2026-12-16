import type { VaultErrorKind } from '../../../../app/session'
import { NEEDS_SIGN_IN, STATUS_LINE } from '../../../labels'

export interface StatusLineInput {
  online: boolean
  syncError: { kind: VaultErrorKind } | null
  signInError: { kind: VaultErrorKind } | null
  /** A sync Allan asked for, or the first one: a background refresh never shows. */
  syncing: boolean
  signedIn: boolean
  diagnostics: number
  /**
   * Notes waiting in the outbox of the leading tab; `overdue` once the oldest has waited more
   * than 5 min; `unreadable` when the outbox could not be read.
   */
  notes: { count: number; overdue: boolean; unreadable?: boolean }
}

export type StatusLineKind = 'storage' | 'offline' | 'read-error' | 'sign-in-error' | 'refreshing' | 'signed-out' | 'diagnostics' | 'up-to-date'

export interface StatusLineState {
  kind: StatusLineKind
  tone: 'info' | 'warning'
  text: string
  /** The action offered next to the text, if any. */
  action?: 'reconnect' | 'retry' | 'sign-in'
}

/**
 * The state shown by the status line: the first that applies, in this order, an outbox
 * that cannot be read first of all. Once a note has waited more than 5 min, the text
 * starts with the count of the waiting notes.
 */
export function statusLineState({ notes, ...input }: StatusLineInput): StatusLineState {
  if (notes.unreadable) return { kind: 'storage', tone: 'warning', text: STATUS_LINE.storageUnreadable }
  if (notes.count === 0) return baseState(input, false)
  if (!notes.overdue) return baseState(input, true)
  const state = baseState(input, false)
  const text = state.kind === 'offline' ? STATUS_LINE.readErrors.offline : state.text
  return { ...state, text: STATUS_LINE.pendingNotes(notes.count) + text }
}

function baseState(
  { online, syncError, signInError, syncing, signedIn, diagnostics }: Omit<StatusLineInput, 'notes'>,
  notesWaiting: boolean,
): StatusLineState {
  if (!online) return { kind: 'offline', tone: 'info', text: notesWaiting ? STATUS_LINE.offlineNotes : STATUS_LINE.offline }
  if (syncError) {
    return {
      kind: 'read-error',
      tone: 'warning',
      text: STATUS_LINE.readErrors[syncError.kind],
      action: NEEDS_SIGN_IN.has(syncError.kind) ? 'reconnect' : 'retry',
    }
  }
  if (signInError) return { kind: 'sign-in-error', tone: 'warning', text: STATUS_LINE.signInError, action: 'reconnect' }
  if (syncing) return { kind: 'refreshing', tone: 'info', text: STATUS_LINE.refreshing }
  if (!signedIn) return { kind: 'signed-out', tone: 'info', text: STATUS_LINE.signedOut, action: 'sign-in' }
  if (diagnostics > 0) return { kind: 'diagnostics', tone: 'info', text: STATUS_LINE.diagnostics(diagnostics) }
  return { kind: 'up-to-date', tone: 'info', text: STATUS_LINE.upToDate }
}
