import { Button } from '../../atoms/Button'
import styles from './StatusLine.module.scss'

export interface StatusLineAction {
  label: string
  onClick: () => void
  disabled?: boolean
}

export interface StatusLineProps {
  tone?: 'info' | 'warning'
  /** One short line, cut with « … » when too long. */
  text: string
  /** Optional action next to the text, e.g. « Se reconnecter ». */
  action?: StatusLineAction
  /** Label of the button that opens the details. */
  detailsLabel: string
  /** Opens the details; the button is passed so that the focus can come back to it. */
  onDetails: (button: HTMLElement) => void
  /** Under the one-column width, the buttons are targets for the finger (the home); the session screen keeps its own. */
  touch?: boolean
  /** The magnifier, before « Détails »: opens the search (a device whose main pointer is a finger). */
  search?: { label: string; onSearch: (button: HTMLElement) => void }
}

/**
 * Status line above the reading: a short text, an optional action and « Détails ».
 * Its height is fixed whatever the state: only its text and its buttons change.
 */
export function StatusLine({ tone = 'info', text, action, detailsLabel, onDetails, touch = false, search }: StatusLineProps) {
  return (
    <div className={[styles.line, styles[tone], touch && styles.touch].filter(Boolean).join(' ')}>
      <p className={styles.text} role="status" title={text}>
        {text}
      </p>
      {action && (
        <Button variant="secondary" className={styles.button} onClick={action.onClick} disabled={action.disabled}>
          {action.label}
        </Button>
      )}
      {search && (
        <Button variant="secondary" className={`${styles.button} ${styles.search}`} onClick={(event) => search.onSearch(event.currentTarget)}>
          {search.label}
        </Button>
      )}
      <Button variant="secondary" className={styles.button} onClick={(event) => onDetails(event.currentTarget)}>
        {detailsLabel}
      </Button>
    </div>
  )
}
