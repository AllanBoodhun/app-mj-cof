import { useId, type Ref } from 'react'
import type { SessionCard } from '../../../app/session'
import { Button } from '../../atoms/Button'
import { useEntityLinks } from '../../entityLinks'
import { BACK_TO_LIST_LABEL, ENTITY_GROUP_LABELS, sessionLabel } from '../../labels'
import { EntityRow } from '../../molecules/EntityRow'
import styles from './SessionCardView.module.scss'

export interface SessionCardViewProps {
  card: SessionCard
  /** « ← »: back to the list of the panel. */
  onClose: () => void
  /** The « ← » button, which takes the focus when the card opens. */
  backRef?: Ref<HTMLButtonElement>
}

/**
 * Card of a session found by « séance N », in place of the list of the session panel:
 * its name, then its PNJ, places, factions and names cited, by group (no PJ, no empty
 * group). Each name opens its card as a `[[…]]` link does; the session shown stays.
 */
export function SessionCardView({ card, onClose, backRef }: SessionCardViewProps) {
  const id = useId()
  const links = useEntityLinks()
  const titleId = `${id}-title`
  return (
    <article className={styles.card} aria-labelledby={titleId}>
      <Button ref={backRef} variant="secondary" className={styles.back} aria-label={BACK_TO_LIST_LABEL} onClick={onClose}>
        ←
      </Button>
      <h2 id={titleId} className={styles.name}>
        {sessionLabel(card.number, card.title)}
      </h2>
      {card.groups.map(({ kind, entities }) => {
        const groupId = `${id}-${kind}`
        return (
          <section key={kind} className={styles.group} aria-labelledby={groupId}>
            <h3 id={groupId} className={styles.title}>
              {ENTITY_GROUP_LABELS[kind]}
            </h3>
            <ul className={styles.list}>
              {entities.map((entity) => (
                <EntityRow
                  key={entity.key}
                  name={entity.name}
                  kind={entity.kind}
                  summary={entity.summary}
                  onOpen={links ? (opener) => links.open(entity.key, opener) : undefined}
                />
              ))}
            </ul>
          </section>
        )
      })}
    </article>
  )
}
