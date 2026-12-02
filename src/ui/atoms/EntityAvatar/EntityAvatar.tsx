import type { EntityKind } from '../../../domain/entities'
import styles from './EntityAvatar.module.scss'

export interface EntityAvatarProps {
  name: string
  kind: EntityKind
}

/** First letter of a name, skipping punctuation (e.g. « L'école » → « L »). */
function initialOf(name: string): string {
  return Array.from(name.trim()).find((char) => /[\p{L}\p{N}]/u.test(char))?.toLocaleUpperCase('fr') ?? '?'
}

/** Rounded square in the colour of the entity kind, with the initial of its name (DESIGN.md, entity-avatar). */
export function EntityAvatar({ name, kind }: EntityAvatarProps) {
  return (
    <span className={`${styles.avatar} ${styles[kind]}`} aria-hidden="true">
      {initialOf(name)}
    </span>
  )
}
