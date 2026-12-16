import { Message } from '../../../atoms/Message'
import { APP_TITLE, LOADING, OFFLINE_EMPTY, RECONNECT_LABEL } from '../../../labels'
import { StatusNotice } from '../../../molecules/StatusNotice'
import { SignInPanel } from '../../../organisms/SignInPanel'
import { SingleColumn } from '../../../templates/SingleColumn'
import { SignInNotice } from '../SignInNotice'
import type { VaultState } from '../useVault'

export interface SessionGateProps {
  vault: VaultState
}

/** The screens before any vault: the wait for the cache, then the sign-in when nothing is on this device yet. */
export function SessionGate({ vault }: SessionGateProps) {
  const { snapshot, signingIn, signInError, syncError } = vault
  if (!snapshot) {
    return (
      <SingleColumn title={APP_TITLE}>
        <Message>{LOADING}</Message>
      </SingleColumn>
    )
  }
  // Nothing on this device yet: signing in comes first.
  return (
    <SingleColumn title={APP_TITLE}>
      {!vault.online && <StatusNotice>{OFFLINE_EMPTY}</StatusNotice>}
      <SignInPanel onSignIn={vault.signIn} busy={signingIn} label={signInError || syncError ? RECONNECT_LABEL : undefined}>
        <SignInNotice error={signInError} />
      </SignInPanel>
    </SingleColumn>
  )
}
