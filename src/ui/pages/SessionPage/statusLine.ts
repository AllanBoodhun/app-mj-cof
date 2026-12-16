import { RECONNECT_LABEL, RETRY, SIGN_IN } from '../../labels'
import type { StatusLineAction } from '../../molecules/StatusLine'
import type { VaultState } from './useVault'
import { statusLineState, type StatusLineState } from './VaultStatus'

/** What the status line shows, on the session screen and on the home alike: its tone, its text and its action. */
export function statusLine(vault: VaultState, diagnostics: number, notes: { count: number; overdue: boolean; unreadable?: boolean }) {
  const state = statusLineState({
    online: vault.online,
    syncError: vault.syncError,
    signInError: vault.signInError,
    syncing: vault.syncing,
    signedIn: vault.signedIn,
    diagnostics,
    notes: { count: notes.count, overdue: notes.overdue, unreadable: notes.unreadable },
  })
  const actions: Record<NonNullable<StatusLineState['action']>, StatusLineAction> = {
    reconnect: { label: RECONNECT_LABEL, onClick: vault.signIn, disabled: vault.signingIn },
    retry: { label: RETRY, onClick: vault.sync, disabled: vault.syncing },
    'sign-in': { label: SIGN_IN, onClick: vault.signIn, disabled: vault.signingIn },
  }
  return { tone: state.tone, text: state.text, action: state.action && actions[state.action] }
}
