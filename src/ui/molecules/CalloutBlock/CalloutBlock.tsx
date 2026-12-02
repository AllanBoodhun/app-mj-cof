import { useId, useState, type ReactNode } from 'react'
import { Chevron } from '../../atoms/Chevron'
import { KindBadge } from '../../atoms/KindBadge'
import { calloutBadge, initialOpen, toggleOpen, type CalloutKindName } from './calloutState'
import styles from './CalloutBlock.module.scss'

export interface CalloutBlockProps {
  kind: CalloutKindName
  /** Type as written in the vault, shown for a generic callout. */
  rawKind: string
  /** `-` → true, `+` → false, no sign → null. */
  folded: boolean | null
  /** Title, rendered without interactive links (it sits inside the toggle button). */
  title?: ReactNode
  /** Body: the blocks of the callout. */
  children: ReactNode
}

/** A typed block: coloured edge, badge, header button that opens and closes the body. */
export function CalloutBlock({ kind, rawKind, folded, title, children }: CalloutBlockProps) {
  // Kept as long as the screen stays open; nothing else changes it.
  const [open, setOpen] = useState(() => initialOpen(kind, folded))
  const bodyId = useId()
  const badge = calloutBadge(kind, rawKind)
  return (
    <section className={`${styles.callout} ${styles[badge.tone]}`} data-kind={kind}>
      <button
        type="button"
        className={styles.header}
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen(toggleOpen)}
      >
        <KindBadge label={badge.label} tone={badge.tone} />
        <span className={styles.title}>{title}</span>
        <Chevron open={open} />
      </button>
      <div id={bodyId} className={`${styles.body} ${kind === 'lire' ? styles.readAloud : ''}`} hidden={!open}>
        {children}
      </div>
    </section>
  )
}
