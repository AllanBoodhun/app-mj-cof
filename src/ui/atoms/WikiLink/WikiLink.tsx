import styles from './WikiLink.module.scss'

export interface WikiLinkProps {
  /** Text shown: the alias of `[[Cible|alias]]`, otherwise the target. */
  label: string
  /** Note the link points to, as written. */
  target: string
  /** Key of the card the link opens; without it, or without `onOpen`, the link is plain text. */
  entityKey?: string | null
  /** Opens the card; the button is passed so that the focus can come back to it. */
  onOpen?: (key: string, opener: HTMLElement) => void
  /** False inside another control (e.g. a callout header): shown as link text only. */
  interactive?: boolean
}

/** A `[[…]]` link: a button that opens its card in the session panel, or plain text when it names none. */
export function WikiLink({ label, target, entityKey, onOpen, interactive = true }: WikiLinkProps) {
  if (!interactive) return <span className={styles.link}>{label}</span>
  if (!entityKey || !onOpen) return <span data-target={target}>{label}</span>
  return (
    <button
      type="button"
      className={`${styles.link} ${styles.button}`}
      data-target={target}
      onClick={(event) => onOpen(entityKey, event.currentTarget)}
    >
      {label}
    </button>
  )
}
