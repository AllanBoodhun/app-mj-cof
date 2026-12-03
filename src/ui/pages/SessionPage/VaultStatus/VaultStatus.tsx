import { useId, type Ref } from 'react'
import type { VaultSnapshot } from '../../../../app/session'
import { Button } from '../../../atoms/Button'
import { Message } from '../../../atoms/Message'
import {
  BACK_TO_LIST_LABEL,
  CACHE_KEPT,
  CACHED_NEEDS_SIGN_IN,
  diagnosticLabel,
  DIAGNOSTICS,
  LOADING,
  NEEDS_SIGN_IN,
  NO_DIAGNOSTICS,
  NO_PREPARATION,
  OFFLINE,
  OFFLINE_EMPTY,
  READ_ERRORS,
  RECONNECT_LABEL,
  REFRESHING,
  RETRY,
  SIGN_IN_TO_REFRESH,
  SIGNING_IN,
  VAULT_STATUS_TITLE,
} from '../../../labels'
import { FolderForm } from '../../../molecules/FolderForm'
import { StatusNotice } from '../../../molecules/StatusNotice'
import { SignInNotice } from '../SignInNotice'
import type { VaultState } from '../useVault'
import styles from './VaultStatus.module.scss'

export interface VaultStatusProps {
  snapshot: VaultSnapshot
  vault: VaultState
  /** « ← »: back to the list of the panel. Absent in the reading column, when no preparation is shown. */
  onClose?: () => void
  /** The « ← » button, which takes the focus when the view opens. */
  backRef?: Ref<HTMLButtonElement>
}

/**
 * « État du grimoire »: the full message of the current state and its detail, the sign-in
 * error, the folder form once signed in, and the diagnostics of the vault. Opened in the
 * panel like a card, or shown in the reading column when there is no preparation to read.
 */
export function VaultStatus({ snapshot, vault, onClose, backRef }: VaultStatusProps) {
  const titleId = useId()
  const { signedIn, signingIn, signInError, syncError } = vault
  const preparation = snapshot.preparation
  const reconnect = { label: RECONNECT_LABEL, onClick: vault.signIn, disabled: signingIn }
  const retry = { label: RETRY, onClick: vault.sync, disabled: vault.syncing }
  const kept = preparation ? ` ${CACHE_KEPT}` : ''

  return (
    <section className={onClose ? `${styles.status} ${styles.inPanel}` : styles.status} aria-labelledby={titleId}>
      {onClose && (
        <Button ref={backRef} variant="secondary" className={styles.back} aria-label={BACK_TO_LIST_LABEL} onClick={onClose}>
          ←
        </Button>
      )}
      <h2 id={titleId} className={styles.title}>
        {VAULT_STATUS_TITLE}
      </h2>
      {!vault.online ? (
        <StatusNotice>{snapshot.cached ? OFFLINE : OFFLINE_EMPTY}</StatusNotice>
      ) : syncError ? (
        <StatusNotice tone="warning" detail={syncError.detail} action={NEEDS_SIGN_IN.has(syncError.kind) ? reconnect : retry}>
          {READ_ERRORS[syncError.kind] + kept}
        </StatusNotice>
      ) : (
        !signedIn && (
          <StatusNotice
            action={{ label: signingIn ? SIGNING_IN : SIGN_IN_TO_REFRESH, onClick: vault.signIn, disabled: signingIn }}
          >
            {CACHED_NEEDS_SIGN_IN}
          </StatusNotice>
        )
      )}
      <SignInNotice error={signInError} />
      {signedIn && <FolderForm value={vault.folder} onChange={vault.setFolder} onSubmit={vault.sync} busy={vault.syncing} />}
      {/* Only for a sync Allan asked for or the first one: a background refresh never shows here. */}
      {vault.syncing && <Message>{snapshot.cached ? REFRESHING : LOADING}</Message>}
      {!preparation && !vault.syncing && (snapshot.cached || vault.synced) && <Message>{NO_PREPARATION}</Message>}
      {snapshot.diagnostics.length > 0 ? (
        <StatusNotice items={snapshot.diagnostics.map((d) => (d.path ? diagnosticLabel(d.path, d.message) : d.message))}>
          {DIAGNOSTICS}
        </StatusNotice>
      ) : (
        <Message>{NO_DIAGNOSTICS}</Message>
      )}
    </section>
  )
}
