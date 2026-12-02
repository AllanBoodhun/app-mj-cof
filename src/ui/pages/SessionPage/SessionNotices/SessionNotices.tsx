import type { VaultSnapshot } from '../../../../app/session'
import { Message } from '../../../atoms/Message'
import { AwayBanner } from '../../../molecules/AwayBanner'
import { FolderForm } from '../../../molecules/FolderForm'
import { ReadingBanner } from '../../../molecules/ReadingBanner'
import { StatusNotice } from '../../../molecules/StatusNotice'
import {
  CACHE_KEPT,
  CACHED_NEEDS_SIGN_IN,
  DIAGNOSTICS,
  LOADING,
  NEEDS_SIGN_IN,
  NO_PREPARATION,
  OFFLINE,
  OFFLINE_EMPTY,
  READ_ERRORS,
  REFRESHING,
} from '../messages'
import { SignInNotice } from '../SignInNotice'
import type { SceneState } from '../useSceneState'
import type { VaultState } from '../useVault'

export interface SessionNoticesProps {
  snapshot: VaultSnapshot
  vault: VaultState
  scenes: SceneState
  onReturn: () => void
}

/**
 * Status messages above the reading scroller: always visible, they never move the text.
 * The reading banner and the reminder come first: the scene read and played stay in sight (AD-10).
 * Both keep their height in every state, so that a change of scene never moves the reading.
 */
export function SessionNotices({ snapshot, vault, scenes, onReturn }: SessionNoticesProps) {
  const { signedIn, signingIn, signInError, syncError } = vault
  const preparation = snapshot.preparation
  const reconnect = { label: 'Se reconnecter', onClick: vault.signIn, disabled: signingIn }
  const retry = { label: 'Réessayer', onClick: vault.sync, disabled: vault.syncing }
  const kept = preparation ? ` ${CACHE_KEPT}` : ''

  return (
    <>
      {preparation && (
        <ReadingBanner
          reading={scenes.reading}
          noPlaying={scenes.playing === null}
          readOnly={scenes.readOnly}
          onPlay={scenes.playReading}
          canPlay={scenes.canPlay}
          playDisabled={scenes.playDisabled}
        />
      )}
      {preparation && (
        <AwayBanner readingNumber={scenes.readingNumber} playing={scenes.playing} away={scenes.away} onReturn={onReturn} />
      )}
      {!vault.online ? (
        <StatusNotice>{snapshot.cached ? OFFLINE : OFFLINE_EMPTY}</StatusNotice>
      ) : syncError ? (
        <StatusNotice
          tone="warning"
          detail={syncError.detail}
          action={NEEDS_SIGN_IN.has(syncError.kind) ? reconnect : retry}
        >
          {READ_ERRORS[syncError.kind] + kept}
        </StatusNotice>
      ) : (
        !signedIn && (
          <StatusNotice
            action={{ label: signingIn ? 'Connexion…' : 'Se connecter pour actualiser', onClick: vault.signIn, disabled: signingIn }}
          >
            {CACHED_NEEDS_SIGN_IN}
          </StatusNotice>
        )
      )}
      <SignInNotice error={signInError} />
      {signedIn && (
        <FolderForm value={vault.folder} onChange={vault.setFolder} onSubmit={vault.sync} busy={vault.syncing} />
      )}
      {/* Only for a sync Allan asked for or the first one: a background refresh never shows here. */}
      {vault.syncing && <Message>{snapshot.cached ? REFRESHING : LOADING}</Message>}
      {snapshot.diagnostics.length > 0 && (
        <StatusNotice items={snapshot.diagnostics.map((d) => (d.path ? `${d.path} : ${d.message}` : d.message))}>
          {DIAGNOSTICS}
        </StatusNotice>
      )}
      {!preparation && !vault.syncing && (snapshot.cached || vault.synced) && <Message>{NO_PREPARATION}</Message>}
    </>
  )
}
