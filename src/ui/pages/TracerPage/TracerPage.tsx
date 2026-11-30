import { useState } from 'react'
import type { PreparationState, SignInResult, Tracer } from '../../../app/tracer'
import { Button } from '../../atoms/Button'
import { Message } from '../../atoms/Message'
import { FolderForm } from '../../molecules/FolderForm'
import { Outline } from '../../organisms/Outline'
import { SignInPanel } from '../../organisms/SignInPanel'
import { SingleColumn } from '../../templates/SingleColumn'
import { LOADING, NEEDS_SIGN_IN, NO_PREPARATION, READ_ERRORS, SIGN_IN_ERRORS } from './messages'
import styles from './TracerPage.module.scss'

type SignInError = Extract<SignInResult, { status: 'error' }>

export interface TracerPageProps {
  tracer: Tracer
}

/** First-slice screen: sign in, paste the vault folder, see the latest preparation's outline. */
export function TracerPage({ tracer }: TracerPageProps) {
  const [signedIn, setSignedIn] = useState(tracer.isSignedIn())
  const [signingIn, setSigningIn] = useState(false)
  const [signInError, setSignInError] = useState<SignInError | null>(null)
  const [folder, setFolder] = useState(tracer.savedRootFolder)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<PreparationState | null>(null)

  const open = async (ref: string) => {
    setLoading(true)
    setResult(await tracer.openLatestPreparation(ref))
    setLoading(false)
  }

  const signIn = async () => {
    setSigningIn(true)
    const outcome = await tracer.signIn()
    setSigningIn(false)
    if (outcome.status === 'error') {
      setSignInError(outcome)
      setSignedIn(false)
      return
    }
    setSignInError(null)
    setSignedIn(true)
    if (folder.trim()) await open(folder)
  }

  if (!signedIn) {
    return (
      <SingleColumn title="Journal de quête">
        <SignInPanel
          onSignIn={signIn}
          busy={signingIn}
          label={signInError ? 'Se reconnecter' : undefined}
        >
          {signInError && (
            <Message tone="warning" detail={signInError.detail}>
              {SIGN_IN_ERRORS[signInError.kind]}
            </Message>
          )}
        </SignInPanel>
      </SingleColumn>
    )
  }

  return (
    <SingleColumn title="Journal de quête">
      <FolderForm value={folder} onChange={setFolder} onSubmit={() => open(folder)} busy={loading} />
      {loading && <Message>{LOADING}</Message>}
      {!loading && result?.status === 'none' && <Message>{NO_PREPARATION}</Message>}
      {!loading && result?.status === 'error' && (
        <div className={styles.error}>
          <Message tone="warning" detail={result.detail}>
            {READ_ERRORS[result.kind]}
          </Message>
          {NEEDS_SIGN_IN.has(result.kind) && (
            <div>
              <Button variant="secondary" onClick={signIn} disabled={signingIn}>
                Se reconnecter
              </Button>
            </div>
          )}
        </div>
      )}
      {!loading && result?.status === 'ok' && (
        <Outline
          heading={sessionHeading(result.preparation.sessionNumber, result.preparation.sessionTitle)}
          meta={`${result.preparation.adventure} · Préparation.md`}
          outline={result.preparation.outline}
        />
      )}
    </SingleColumn>
  )
}

function sessionHeading(number: number, title: string): string {
  const label = `Séance ${String(number).padStart(2, '0')}`
  return title ? `${label} · ${title}` : label
}
