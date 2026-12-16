import { useId, type Ref } from 'react'
import type { NoteCard } from '../../../app/session'
import { Button } from '../../atoms/Button'
import { BACK_TO_LIST_LABEL, HOUSE_RULE_LABEL, noteMetaLabel, sessionLabel } from '../../labels'
import styles from './NoteCardView.module.scss'

export interface NoteCardViewProps {
  card: NoteCard
  /** « ← »: back to the list of the panel. */
  onClose: () => void
  /** The « ← » button, which takes the focus when the card opens. */
  backRef?: Ref<HTMLButtonElement>
}

/**
 * Card of a note of a session journal, in place of the list of the session panel: its session
 * (« Séance 02 · La crypte »), its time and scene, « Règle maison » when it is marked, then its full
 * text. Nothing on it is a link or a button but « ← ».
 */
export function NoteCardView({ card, onClose, backRef }: NoteCardViewProps) {
  const titleId = useId()
  return (
    <article className={styles.sheet} aria-labelledby={titleId}>
      <Button ref={backRef} variant="secondary" className={styles.back} aria-label={BACK_TO_LIST_LABEL} onClick={onClose}>
        ←
      </Button>
      <header className={styles.header}>
        <h2 id={titleId} className={styles.name}>
          {sessionLabel(card.number, card.title)}
        </h2>
        <p className={styles.meta}>{noteMetaLabel(card.time, card.scene)}</p>
        {card.houseRule && <p className={styles.meta}>{HOUSE_RULE_LABEL}</p>}
      </header>
      <p className={styles.body}>{card.text}</p>
    </article>
  )
}
