import type { VaultSnapshot } from '../../../../app/session'
import { DETAILS_LABEL, RECONNECT_LABEL, RETRY, SIGN_IN } from '../../../labels'
import { AwayBanner } from '../../../molecules/AwayBanner'
import { ReadingBanner } from '../../../molecules/ReadingBanner'
import { StatusLine, type StatusLineAction } from '../../../molecules/StatusLine'
import type { SceneState } from '../useSceneState'
import type { VaultState } from '../useVault'
import { statusLineState } from '../VaultStatus'

export interface SessionNoticesProps {
  snapshot: VaultSnapshot
  vault: VaultState
  scenes: SceneState
  /** Notes waiting in the outbox, as the leading tab shows them (none in any other tab). */
  notes: { count: number; overdue: boolean }
  onReturn: () => void
  /** Opens « État du grimoire » in the panel; the button gets the focus back when it closes. */
  onDetails: (button: HTMLElement) => void
}

/**
 * The header above the reading scroller while a preparation is shown: the reading banner,
 * the reminder and the status line, always these three and each of fixed height, so that
 * no state of the vault nor change of scene ever moves the text (AD-10). The long messages,
 * the folder form and the diagnostics are in « État du grimoire », behind « Détails ».
 */
export function SessionNotices({ snapshot, vault, scenes, notes, onReturn, onDetails }: SessionNoticesProps) {
  if (!snapshot.preparation) return null
  const state = statusLineState({
    online: vault.online,
    syncError: vault.syncError,
    signInError: vault.signInError,
    syncing: vault.syncing,
    signedIn: vault.signedIn,
    diagnostics: snapshot.diagnostics.length,
    notes: { count: notes.count, overdue: notes.overdue },
  })
  const actions: Record<NonNullable<typeof state.action>, StatusLineAction> = {
    reconnect: { label: RECONNECT_LABEL, onClick: vault.signIn, disabled: vault.signingIn },
    retry: { label: RETRY, onClick: vault.sync, disabled: vault.syncing },
    'sign-in': { label: SIGN_IN, onClick: vault.signIn, disabled: vault.signingIn },
  }

  return (
    <>
      <ReadingBanner
        reading={scenes.reading}
        noPlaying={scenes.playing === null}
        readOnly={scenes.readOnly}
        onPlay={scenes.playReading}
        canPlay={scenes.canPlay}
        playDisabled={scenes.playDisabled}
      />
      <AwayBanner readingNumber={scenes.readingNumber} playing={scenes.playing} away={scenes.away} onReturn={onReturn} />
      <StatusLine
        tone={state.tone}
        text={state.text}
        action={state.action && actions[state.action]}
        detailsLabel={DETAILS_LABEL}
        onDetails={onDetails}
      />
    </>
  )
}
