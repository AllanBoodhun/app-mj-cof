import type { RefObject } from 'react'
import { Button } from '../../../atoms/Button'
import type { DrawerSide } from '../useDrawerFocus'
import styles from './DrawerBar.module.scss'

export interface DrawerBarProps {
  open: DrawerSide | null
  onToggle: (side: DrawerSide) => void
  labels: Record<DrawerSide, string>
  /** `id` of each drawer, for `aria-controls`. */
  ids: Record<DrawerSide, string>
  buttons: Record<DrawerSide, RefObject<HTMLButtonElement | null>>
}

/** Bar of fixed height over the one-column screen: the outline button on the left, the panel button on the right. */
export function DrawerBar({ open, onToggle, labels, ids, buttons }: DrawerBarProps) {
  const button = (side: DrawerSide) => (
    <Button
      ref={buttons[side]}
      variant="secondary"
      aria-expanded={open === side}
      aria-controls={ids[side]}
      onClick={() => onToggle(side)}
    >
      {labels[side]}
    </Button>
  )
  return (
    <div className={styles.bar}>
      {button('outline')}
      {button('panel')}
    </div>
  )
}
