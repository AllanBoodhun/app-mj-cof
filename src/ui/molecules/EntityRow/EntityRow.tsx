import type { EntityKind } from '../../../domain/entities'
import { EntityAvatar } from '../../atoms/EntityAvatar'
import styles from './EntityRow.module.scss'

export interface EntityRowProps {
  name: string
  kind: EntityKind
  /** One-line summary, when the entity has one. */
  summary?: string
}

/** An entity of the session panel: a button, so that Tab reaches it. No action until lot 9 opens the sheet. */
export function EntityRow({ name, kind, summary }: EntityRowProps) {
  return (
    <li>
      <button type="button" className={styles.row}>
        <EntityAvatar name={name} kind={kind} />
        <span className={styles.text}>
          <span className={styles.name}>{name}</span>
          {summary && <span className={styles.summary}>{summary}</span>}
        </span>
      </button>
    </li>
  )
}
