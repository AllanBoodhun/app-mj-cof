import styles from './Chevron.module.scss'

export interface ChevronProps {
  open: boolean
}

/** ▸ closed, ▾ open. Decorative: the state is carried by `aria-expanded` on the control. */
export function Chevron({ open }: ChevronProps) {
  return (
    <span className={styles.chevron} aria-hidden="true">
      {open ? '▾' : '▸'}
    </span>
  )
}
