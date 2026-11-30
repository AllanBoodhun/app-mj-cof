import type { ReactNode } from 'react'
import { Button } from '../../atoms/Button'
import styles from './SignInPanel.module.scss'

export interface SignInPanelProps {
  onSignIn: () => void
  busy?: boolean
  /** Button label when not busy. */
  label?: string
  /** Shown under the button, e.g. why the last attempt failed. */
  children?: ReactNode
}

export function SignInPanel({ onSignIn, busy = false, label = 'Se connecter avec Google', children }: SignInPanelProps) {
  return (
    <section className={styles.panel} aria-labelledby="sign-in-title">
      <h2 id="sign-in-title" className={styles.title}>
        Connexion
      </h2>
      <p className={styles.text}>
        Connecte-toi avec ton compte Google pour que l'application lise ton vault dans Drive. Elle ne
        modifie rien.
      </p>
      <div>
        <Button onClick={onSignIn} disabled={busy}>
          {busy ? 'Connexion…' : label}
        </Button>
      </div>
      {children}
    </section>
  )
}
