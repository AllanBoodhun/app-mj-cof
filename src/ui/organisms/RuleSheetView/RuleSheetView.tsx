import { useId, type ReactNode, type Ref } from 'react'
import type { RuleCard } from '../../../app/session'
import type { Block } from '../../../domain/preparation'
import { Button } from '../../atoms/Button'
import { BACK_TO_LIST_LABEL, ruleSourceLabel } from '../../labels'
import styles from './RuleSheetView.module.scss'

export interface RuleSheetViewProps {
  card: RuleCard
  /** « ← »: back to the list of the panel. */
  onClose: () => void
  /** The « ← » button, which takes the focus when the card opens. */
  backRef?: Ref<HTMLButtonElement>
  /** Renders a list of blocks (the page passes `BlockList`: organisms never import each other, AD-14). */
  renderBlocks: (blocks: readonly Block[]) => ReactNode
}

/**
 * Card of a rule of the grimoire, in place of the list of the session panel: its title,
 * its source just under it (« COF p. 221 », « Règle maison », « Source non indiquée »),
 * then its text, whose `[[…]]` links open their cards.
 */
export function RuleSheetView({ card, onClose, backRef, renderBlocks }: RuleSheetViewProps) {
  const titleId = useId()
  return (
    <article className={styles.sheet} aria-labelledby={titleId}>
      <Button ref={backRef} variant="secondary" className={styles.back} aria-label={BACK_TO_LIST_LABEL} onClick={onClose}>
        ←
      </Button>
      <header className={styles.header}>
        <h2 id={titleId} className={styles.name}>
          {card.name}
        </h2>
        <p className={styles.source}>{ruleSourceLabel(card.source)}</p>
      </header>
      {card.blocks.length > 0 && <div className={styles.body}>{renderBlocks(card.blocks)}</div>}
    </article>
  )
}
