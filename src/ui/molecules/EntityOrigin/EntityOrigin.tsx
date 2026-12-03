import type { EntityOrigin as Origin } from '../../../domain/entities'
import styles from './EntityOrigin.module.scss'
import { originLabel } from './originLabel'

export interface EntityOriginProps {
  origin: Origin
}

/**
 * The origin of a name and its excerpt, the name marked. Without excerpt
 * (a sheet without text, an empty callout), the origin alone.
 */
export function EntityOrigin({ origin }: EntityOriginProps) {
  return (
    <span className={styles.origin}>
      <span className={styles.source}>{originLabel(origin)}</span>
      {origin.excerpt.length > 0 && (
        <span className={styles.excerpt}>
          {origin.excerpt.map((part, index) => (part.name ? <mark key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>))}
        </span>
      )}
    </span>
  )
}
