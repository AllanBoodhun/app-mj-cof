import type { ReactNode } from 'react'
import { Button } from '../../atoms/Button'
import { SIGN_IN_EXPLANATION, SIGN_IN_TITLE, SIGN_IN_WITH_GOOGLE, SIGNING_IN } from '../../labels'
import styles from './SignInPanel.module.scss'

export interface SignInPanelProps {
  onSignIn: () => void
  busy?: boolean
  /** Button label when not busy. */
  label?: string
  /** Shown under the button, e.g. why the last attempt failed. */
  children?: ReactNode
}

export function SignInPanel({ onSignIn, busy = false, label = SIGN_IN_WITH_GOOGLE, children }: SignInPanelProps) {
  return (
    <section className={styles.panel} aria-labelledby="sign-in-title">
      <h2 id="sign-in-title" className={styles.title}>
        {SIGN_IN_TITLE}
      </h2>
      <p className={styles.text}>{SIGN_IN_EXPLANATION}</p>
      <div>
        <Button onClick={onSignIn} disabled={busy}>
          {busy ? SIGNING_IN : label}
        </Button>
      </div>
      {children}
    </section>
  )
}
