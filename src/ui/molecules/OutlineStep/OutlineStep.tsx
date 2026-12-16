import { DONE_MARK, PLAYING_DEDUCED_TAG_LABEL, PLAYING_TAG_LABEL, UNTITLED_SCENE_LABEL } from '../../labels'
import styles from './OutlineStep.module.scss'

export interface OutlineStepProps {
  /** 1-based rank of the scene within the session. */
  number: number
  title: string
  /** The scene Allan marked as being played. */
  playing?: boolean
  /** The scene the reading column shows. */
  reading?: boolean
  /** A scene before the one being played. */
  done?: boolean
  /** The scene played is deduced from the last note, not marked by Allan (AD-10). */
  deduced?: boolean
  /** Scrolls the reading column to the scene. */
  onSelect: () => void
}

/** A scene of the outline: a button, so that Tab reaches it and Enter activates it. */
export function OutlineStep({ number, title, playing = false, reading = false, done = false, deduced = false, onSelect }: OutlineStepProps) {
  const classes = [styles.step, playing && styles.playing, reading && styles.reading, done && styles.done]
    .filter(Boolean)
    .join(' ')
  return (
    <li>
      <button type="button" className={classes} onClick={onSelect} aria-current={playing ? 'step' : undefined}>
        <span className={styles.number}>{number}</span>
        <span className={styles.title}>
          {done && (
            <span className={styles.mark} aria-hidden="true">
              {DONE_MARK}
            </span>
          )}
          {title || UNTITLED_SCENE_LABEL}
          {playing && <span className={styles.tag}>{deduced ? PLAYING_DEDUCED_TAG_LABEL : PLAYING_TAG_LABEL}</span>}
        </span>
      </button>
    </li>
  )
}
