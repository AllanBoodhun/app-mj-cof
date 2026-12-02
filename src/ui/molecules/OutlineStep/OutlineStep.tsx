import { UNTITLED_SCENE_LABEL } from '../../labels'
import styles from './OutlineStep.module.scss'

export interface OutlineStepProps {
  /** 1-based rank of the scene within the session. */
  number: number
  title: string
  /** Scrolls the reading column to the scene. */
  onSelect: () => void
}

/** A scene of the outline: a button, so that Tab reaches it and Enter activates it. */
export function OutlineStep({ number, title, onSelect }: OutlineStepProps) {
  return (
    <li>
      <button type="button" className={styles.step} onClick={onSelect}>
        <span className={styles.number}>{number}</span>
        <span className={styles.title}>{title || UNTITLED_SCENE_LABEL}</span>
      </button>
    </li>
  )
}
