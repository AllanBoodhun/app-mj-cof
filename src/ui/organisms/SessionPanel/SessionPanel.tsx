import type { EntityGroup } from '../../../domain/entities'
import { ENTITY_GROUP_LABELS, NO_NPC_LABEL } from '../../labels'
import { EntityRow } from '../../molecules/EntityRow'
import styles from './SessionPanel.module.scss'

export interface SessionPanelProps {
  /** Groups of the session, in display order (PJ, PNJ, lieux, factions, aussi cités). */
  groups: readonly EntityGroup[]
}

/**
 * Right-hand column of the session screen: the entities of the session, by
 * group. An empty group is hidden, except PNJ, which says so.
 */
export function SessionPanel({ groups }: SessionPanelProps) {
  return (
    <aside className={styles.panel} aria-label="Panneau de séance">
      {groups.map(({ kind, entities }) => {
        if (entities.length === 0 && kind !== 'npc') return null
        const titleId = `session-panel-${kind}`
        return (
          <section key={kind} className={styles.group} aria-labelledby={titleId}>
            <h2 id={titleId} className={styles.title}>
              {ENTITY_GROUP_LABELS[kind]}
            </h2>
            {entities.length === 0 ? (
              <p className={styles.empty}>{NO_NPC_LABEL}</p>
            ) : (
              <ul className={styles.list}>
                {entities.map((entity) => (
                  <EntityRow key={entity.key} name={entity.name} kind={entity.kind} summary={entity.summary} />
                ))}
              </ul>
            )}
          </section>
        )
      })}
    </aside>
  )
}
