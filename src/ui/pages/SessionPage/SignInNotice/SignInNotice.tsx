import { Message } from '../../../atoms/Message'
import { SIGN_IN_ERRORS } from '../../../labels'
import type { SignInError } from '../useVault'

export interface SignInNoticeProps {
  error: SignInError | null
}

/** The failure of the last sign-in, if any. */
export function SignInNotice({ error }: SignInNoticeProps) {
  return (
    error && (
      <Message tone="warning" detail={error.detail}>
        {SIGN_IN_ERRORS[error.kind]}
      </Message>
    )
  )
}
