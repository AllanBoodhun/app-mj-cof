import type { EntityKind } from '../../../domain/entities'
import { EntityAvatar } from '../../atoms/EntityAvatar'
import styles from './EntityRow.module.scss'

export interface EntityRowProps {
  name: string
  kind: EntityKind
  /** One-line summary, when the entity has one. */
  summary?: string
  /** Opens the card of the entity; the row is passed so that the focus can come back to it. */
  onOpen?: (opener: HTMLElement) => void
}

/** An entity of the session panel: a button, so that Tab reaches it, that opens its card. */
export function EntityRow({ name, kind, summary, onOpen }: EntityRowProps) {
  return (
    <li>
      <button type="button" className={styles.row} onClick={onOpen && ((event) => onOpen(event.currentTarget))}>
        <EntityAvatar name={name} kind={kind} />
        <span className={styles.text}>
          <span className={styles.name}>{name}</span>
          {summary && <span className={styles.summary}>{summary}</span>}
        </span>
      </button>
    </li>
  )
}
