import styles from './KindBadge.module.scss'

/** Colour family of a badge; `neutral` is for callout types the vault does not define (AD-4). */
export type BadgeTone = 'read-aloud' | 'npc' | 'secret' | 'stats' | 'off-source' | 'encounters' | 'rule' | 'neutral'

export interface KindBadgeProps {
  /** Text of the badge, already in capitals (e.g. « SECRET MJ »). */
  label: string
  tone: BadgeTone
}

/** Text badge of a typed block: the type reads without relying on the colour. */
export function KindBadge({ label, tone }: KindBadgeProps) {
  return <span className={`${styles.badge} ${styles[tone]}`}>{label}</span>
}
