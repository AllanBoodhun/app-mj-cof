import styles from './WikiLink.module.scss'

export interface WikiLinkProps {
  /** Text shown: the alias of `[[Cible|alias]]`, otherwise the target. */
  label: string
  /** Note the link points to; kept for the sheet that lot 8 will open. */
  target: string
  /** False inside another control (e.g. a callout header): shown as link text only. */
  interactive?: boolean
}

/** A `[[…]]` link of the reading text. Focusable, without action until lot 8 opens the sheet. */
export function WikiLink({ label, target, interactive = true }: WikiLinkProps) {
  if (!interactive) return <span className={styles.link}>{label}</span>
  return (
    <button type="button" className={`${styles.link} ${styles.button}`} data-target={target}>
      {label}
    </button>
  )
}
