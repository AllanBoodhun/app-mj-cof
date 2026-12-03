import { useId, type ReactNode, type Ref } from 'react'
import type { EntityCard } from '../../../domain/entities'
import type { Block } from '../../../domain/preparation'
import { Button } from '../../atoms/Button'
import { EntityAvatar } from '../../atoms/EntityAvatar'
import { APPEARS_IN_LABEL, BACK_TO_LIST_LABEL, CITED_IN_LABEL, NO_SHEET_LABEL, SHEET_META_LABELS } from '../../labels'
import { EntityOrigin } from '../../molecules/EntityOrigin'
import { InlineContent } from '../../molecules/InlineContent'
import styles from './EntitySheetView.module.scss'

export interface EntitySheetViewProps {
  card: EntityCard
  /** « ← »: back to the list of the panel. */
  onClose: () => void
  /** The « ← » button, which takes the focus when the card opens. */
  backRef?: Ref<HTMLButtonElement>
  /** Renders a list of blocks (the page passes `BlockList`: organisms never import each other, AD-14). */
  renderBlocks: (blocks: readonly Block[]) => ReactNode
}

/**
 * Card of an entity, in place of the list of the session panel: avatar and
 * name, summary, `statut` / `faction` / `lieu`, then the body of the sheet.
 * A name without sheet says so, lists the scenes that cite it, and tells the
 * session it comes from with its excerpt (a sheet is its own origin).
 */
export function EntitySheetView({ card, onClose, backRef, renderBlocks }: EntitySheetViewProps) {
  const titleId = useId()
  const minimal = !card.hasSheet && card.blocks.length === 0
  return (
    <article className={styles.sheet} aria-labelledby={titleId}>
      <Button ref={backRef} variant="secondary" className={styles.back} aria-label={BACK_TO_LIST_LABEL} onClick={onClose}>
        ←
      </Button>
      <header className={styles.header}>
        <EntityAvatar name={card.name} kind={card.kind} />
        <h2 id={titleId} className={styles.name}>
          {card.name}
        </h2>
      </header>
      {card.summary && <p className={styles.summary}>{card.summary}</p>}
      {card.meta.length > 0 && (
        <dl className={styles.meta}>
          {card.meta.map(({ key, value }) => (
            <div key={key} className={styles.metaRow}>
              <dt className={styles.metaLabel}>{SHEET_META_LABELS[key]}</dt>
              <dd>
                <InlineContent inlines={value} />
              </dd>
            </div>
          ))}
        </dl>
      )}
      {minimal && <p className={styles.summary}>{NO_SHEET_LABEL}</p>}
      {minimal && card.sceneTitles.length > 0 && (
        <section className={styles.scenes} aria-label={CITED_IN_LABEL}>
          <p className={styles.metaLabel}>{CITED_IN_LABEL}</p>
          <ul className={styles.sceneList}>
            {card.sceneTitles.map((title, index) => (
              <li key={index}>{title}</li>
            ))}
          </ul>
        </section>
      )}
      {card.origin?.type === 'session' && (
        <section className={styles.scenes} aria-label={APPEARS_IN_LABEL}>
          <p className={styles.metaLabel}>{APPEARS_IN_LABEL}</p>
          <EntityOrigin origin={card.origin} />
        </section>
      )}
      {card.blocks.length > 0 && <div className={styles.body}>{renderBlocks(card.blocks)}</div>}
    </article>
  )
}
